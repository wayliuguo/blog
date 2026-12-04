# WebSocket

- **问题**：HTTP 是请求-响应模型，服务端不能主动推；支付成功后要「立刻」通知前端，需要 WebSocket。
- **做法**：NestJS 用 `@WebSocketGateway` 把 WS 事件处理器整合进 IoC 体系。
- **收益**：网关就是一个 Provider，可以被任何 Service 注入使用。

## 网关定义：生命周期钩子 + 房间订阅

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/gateway/orders.gateway.ts`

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

// 支付结果由网关自己广播：长连接握在网关手里，订单服务只管发领域事件
export interface OrderPaidPayload {
  id: number;
  amount: string;
  paidAt: Date | string;
}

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
  broadcastOrderPaid(order: OrderPaidPayload) {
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

网关注册在模块的 `providers` 里，`exports` 后转发层注入它来广播。**长连接握在网关手里，广播也就发生在网关**：支付请求经网关转发到订单服务，结果回到网关时顺手推给订阅房间——订单服务完全不知道有没有人在长连接上：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/gateway/gateway.module.ts`

```ts
import { Module } from '@nestjs/common';
import { OrdersGateway } from './orders.gateway';

@Module({
  providers: [OrdersGateway],
  exports: [OrdersGateway],
})
export class GatewayModule {}
```

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/orders/orders.controller.ts`

```ts
  @Post(':id/pay')
  @HttpCode(200)
  pay(@Param('id', ParseIntPipe) id: number) {
    // WebSocket 连接握在网关手里，支付结果回到网关时由网关自己广播；
    // 订单服务只发 RabbitMQ 事件给通知服务，不关心谁在长连接上
    return toHttp(this.orders.send('orders.pay', { id })).pipe(
      tap((order) => this.wsGateway.broadcastOrderPaid(order as any)),
    );
  }
```

订单服务侧的 `pay` 只做状态流转、事件发布与缓存失效，没有任何 WebSocket 依赖：

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/orders/orders.service.ts`

```ts
  // 支付：事务里改状态 + 写流水 → 发 RabbitMQ 事件给通知服务 → 失效缓存
  // WebSocket 广播不在这里：长连接握在网关手里，支付结果回到网关时由网关自己推
  async pay(id: number) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new BizError(404, `订单 ${id} 不存在`);
    if (order.status !== 0)
      throw new BizError(409, `订单 ${id} 当前状态不可支付`);

    order.status = 1;
    order.paidAt = new Date();

    await this.dataSource.transaction(async (manager) => {
      await manager.save(order);
      const log = new OrderLog();
      log.orderId = order.id;
      log.action = 'paid';
      log.detail = `金额 ¥${order.amount}`;
      await manager.save(log);
    });

    // RabbitMQ 事件：解耦的「支付成功」事件，下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
        paidAt: order.paidAt,
      }),
    );

    await this.redis.client.del(`topics:cache:order:${id}`);
    return order;
  }
```

网关侧的 `ProxyModule` 里 `imports: [GatewayModule]`——转发控制器要用网关，就显式导入网关模块，这保持了「谁用谁导」的依赖方向，哪怕 GatewayModule 本身不是全局的。

## 实测：订阅到广播的全链路

WebSocket 无法用 curl 验证，工程里带了一个最小客户端脚本（socket.io-client）：

> 摘自 `./code/NestJS 专题/nest-gateway/test/ws-test.mjs`（在 nest-gateway 目录下运行：`node test/ws-test.mjs <orderId>`）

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

验证分四步。第一步，先造一笔待支付订单（订单 id 自增，后面以实际返回的 id 为准）：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"王五\",\"productId\":2,\"quantity\":2}" http://localhost:3001/orders
```

```
{"code":0,"data":{"id":5,"userName":"王五","productId":2,"quantity":2,"amount":"199.00","status":0,"createdAt":"2026-12-03T20:18:49.000Z","paidAt":null},"message":"success"}
```

`status: 0` 待支付、`paidAt: null`——这笔订单就是后面链路的主角。

第二步，跑客户端订阅订单 5（WebSocket 不能用 curl，这里是 socket.io-client 客户端脚本）：

```bash
node test/ws-test.mjs 5
```

```
[client] 已连接 socket.id=B3F1vcgAgPgUyfpmAAAA
[client] 订阅回执(Ack): {"subscribed":"order:5"}
[client] 等待 order:paid 广播……（可执行 POST /orders/:id/pay）
```

网关 console 同时出现连接日志：

```
[Nest] 24812 - 2026/12/04 12:19:01 LOG [OrdersGateway] 客户端接入 B3F1vcgAgPgUyfpmAAAA
```

第三步，另开终端支付这笔订单：

```bash
curl -X POST http://localhost:3001/orders/5/pay
```

```
{"code":0,"data":{"id":5,"userName":"王五","productId":2,"quantity":2,"amount":"199.00","status":1,"createdAt":"2026-12-03T20:18:49.000Z","paidAt":"2026-12-04T04:19:03.870Z"},"message":"success"}
```

第四步，看两边的日志——客户端收到广播：

```
[client] 收到广播 order:paid: {"orderId":5,"amount":"199.00","paidAt":"2026-12-04T04:19:03.870Z"}
```

网关打出广播日志：

```
[Nest] 24812 - 2026/12/04 12:19:03 LOG [OrdersGateway] 订单 5 支付成功已广播到房间 order:5
```

从「下单造订单」到「客户端订阅房间」再到「支付触发广播」，完整闭环跑通，延迟在毫秒级。
