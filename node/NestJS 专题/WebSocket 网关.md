# WebSocket 网关：订单房间广播

HTTP 是请求-响应模型，服务端不能主动推。订单支付成功后要「立刻」让前端知道，走 WebSocket。NestJS 用 `@WebSocketGateway` 把 WS 事件处理器整合进 IoC 体系，网关就是一个 Provider——可以被任何 Service 注入使用。

## 网关定义：生命周期钩子 + 房间订阅

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/gateway/orders.gateway.ts`

```ts
import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Order } from '../orders/entities/order.entity';

// WebSocket 网关：默认走 socket.io，监听与 HTTP 同端口（3001）
@WebSocketGateway({ cors: { origin: true } })
export class OrdersGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(OrdersGateway.name);

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    this.logger.log(`客户端接入 ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`客户端断开 ${client.id}`);
  }

  // 客户端发 { event: 'order:subscribe', data: { orderId: 1 } } 加入房间
  @SubscribeMessage('order:subscribe')
  subscribe(
    @MessageBody() data: { orderId: number },
    @ConnectedSocket() client: Socket,
  ) {
    const room = `order:${data.orderId}`;
    void client.join(room);
    // Ack 回执：客户端 emit 带回调时收到这条返回值
    return { subscribed: room };
  }

  // 服务端广播：支付成功后推给订阅了这个订单房间的所有客户端
  broadcastOrderPaid(order: Order) {
    // @WebSocketServer 在首个客户端连接后才会赋值；无人连过时跳过广播
    if (!this.server) {
      this.logger.warn('尚无 WebSocket 客户端连接，跳过 order:paid 广播');
      return;
    }
    this.server.to(`order:${order.id}`).emit('order:paid', {
      orderId: order.id,
      amount: order.amount,
      paidAt: order.paidAt,
    });
    this.logger.log(`订单 ${order.id} 支付成功已广播到房间 order:${order.id}`);
  }
}
```

五个要点：

- **`@WebSocketGateway({ cors: { origin: true } })`** 不传端口：WS 服务器与 HTTP 应用**共用 3001 端口**，socket.io 的握手走 `GET /socket.io`，浏览器端无需跨端口。
- **`@WebSocketServer() server: Server`** 是 socket.io 的服务器实例——`this.server.to(room).emit(...)` 才能主动推。它有一个隐蔽坑：**只有第一个客户端连接后才会赋值**，应用刚启动、无人连过时是 `undefined`，直接 `emit` 会在支付请求里炸出 500。所以 `broadcastOrderPaid` 开头有 `if (!this.server)` 防御——这个坑开发时真实踩过。
- **房间（room）** 是 socket.io 的订阅模型：`client.join('order:12')` 后，`server.to('order:12').emit()` 只会推给房间内成员，比全局广播 + 客户端自己过滤精确得多。
- **`@SubscribeMessage` 的返回值就是 Ack 回执**：客户端 `emit('order:subscribe', data, callback)` 带回调时，callback 收到的就是方法返回的对象。订阅成功与否靠它确认。
- **`OnGatewayConnection` / `OnGatewayDisconnect`** 两个生命周期钩子对应连接建立与断开，打日志便于观察客户端进出。

## 网关是 Provider：Service 直接注入

网关注册在模块的 `providers` 里，`exports` 后任何模块都能注入它来广播——订单服务支付成功后调用的就是 `this.gateway.broadcastOrderPaid(order)`：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/gateway/gateway.module.ts`

```ts
import { Module } from '@nestjs/common';
import { OrdersGateway } from './orders.gateway';

@Module({
  providers: [OrdersGateway],
  exports: [OrdersGateway],
})
export class GatewayModule {}
```

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/orders/orders.service.ts`

```ts
  // 支付：更新状态 → 广播 WS → 发 RMQ 事件（通知中心消费）→ 失效缓存
  async pay(id: number) {
    const repo = this.dataSource.getRepository(Order);
    const order = await repo.findOneBy({ id });
    if (!order) throw new NotFoundException(`订单 ${id} 不存在`);
    if (order.status !== 0)
      throw new HttpException(
        `订单 ${id} 当前状态不可支付`,
        HttpStatus.CONFLICT,
      );

    order.status = 1;
    order.paidAt = new Date();
    await repo.save(order);

    // WebSocket 房间广播：订阅了该订单的客户端实时收到
    this.gateway.broadcastOrderPaid(order);

    // RabbitMQ 事件：解耦的「支付成功」事件，通知中心等下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
      }),
    );

    await this.redis.client.del(`topics:cache:order:${id}`);
    return order;
  }
```

`OrdersModule` 里 `imports: [QueueModule, GatewayModule]`——网关是模块间显式导入的，这保持了「谁用谁导」的依赖方向，哪怕 GatewayModule 本身不是全局的。

## 实测：订阅到广播的全链路

WebSocket 无法用 curl 验证，工程里带了一个最小客户端脚本（socket.io-client）：

> 摘自 `./code/NestJS 专题/nest-topics/test/ws-test.mjs`（运行：`node test/ws-test.mjs 12`）

```js
// WebSocket 演示客户端：订阅订单房间 → 收支付广播
// 运行：node test/ws-test.mjs（需先启动应用并完成一笔支付）
import { io } from 'socket.io-client';

const orderId = Number(process.argv[2] ?? 1);
const socket = io('http://localhost:3001');

socket.on('connect', () => {
  console.log(`[client] 已连接 socket.id=${socket.id}`);
  socket.emit('order:subscribe', { orderId }, (ack) => {
    console.log(`[client] 订阅回执(Ack): ${JSON.stringify(ack)}`);
    console.log(
      '[client] 等待 order:paid 广播……（可执行 POST /orders/:id/pay）',
    );
  });
});

socket.on('order:paid', (payload) => {
  console.log(`[client] 收到广播 order:paid: ${JSON.stringify(payload)}`);
  process.exit(0);
});

socket.on('disconnect', () => console.log('[client] 断开连接'));

setTimeout(() => {
  console.log('[client] 30 秒内未收到广播，退出');
  process.exit(1);
}, 30000);
```

验证分三步。第一步，跑客户端订阅订单 12：

```
[client] 已连接 socket.id=FGAiYnOk7d41qIwiAAAA
[client] 订阅回执(Ack): {"subscribed":"order:12"}
[client] 等待 order:paid 广播……（可执行 POST /orders/:id/pay）
```

服务端 console 同时出现连接日志：

```
[Nest] 25776 - 2026/12/02 21:29:44 LOG [OrdersGateway] 客户端接入 FGAiYnOk7d41qIwiAAAA
```

第二步，另开终端支付这笔订单：

```bash
curl -X POST http://localhost:3001/orders/12/pay
```

```
{"code":0,"data":{"id":12,"userName":"王五","productId":1,"quantity":2,"amount":"798.00","status":1,"createdAt":"2026-12-02T05:29:37.000Z","paidAt":"2026-12-02T13:29:45.338Z"},"message":"success"}
```

第三步，看两边的日志——客户端收到广播：

```
[client] 收到广播 order:paid: {"orderId":12,"amount":"798.00","paidAt":"2026-12-02T13:29:45.338Z"}
```

服务端打出广播日志：

```
[Nest] 25776 - 2026/12/02 21:29:45 LOG [OrdersGateway] 订单 12 支付成功已广播到房间 order:12
```

从「客户端订阅房间」到「支付触发广播」的完整闭环跑通，延迟在毫秒级。

## 附：循环依赖导致网关静默失效的坑

总纲提过、这里展开细节：如果 `main.ts` 里 `@nestjs/microservices` 的 import 排在 `@nestjs/core` 之前，socket.io 网关会**静默失效**——应用照常启动、HTTP 照常服务，但 `/socket.io` 握手一直 404，客户端连接不上，服务端没有任何报错。

根因：`@nestjs/websockets` 的 `SocketModule` 与 `@nestjs/microservices` 之间存在包级循环依赖，Node 的 CJS 循环解析下谁先被加载谁拿到的就是未完成的模块，加载顺序不对时 `SocketModule` 解出 `undefined`，网关的挂载逻辑被整体跳过。

两个症状自查口诀：

- WS 客户端连不上（`/socket.io` 404）+ 服务端 `handleConnection` 从不打印 → 先查 `main.ts` 的 import 顺序；
- 支付时 500、日志没有广播记录 → 是 `@WebSocketServer` 未初始化（无人连过就支付），网关要加 `if (!this.server)` 防御。

两个坑的表象都是「网关没工作」，一个是编译期加载顺序问题，一个是运行期实例未就绪问题，排查时按这个顺序过。
