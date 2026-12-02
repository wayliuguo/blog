# RabbitMQ：事件广播与消费

RabbitMQ 在订单域里承担「支付成功」事件的广播：支付一发生，HTTP 层 emit 一个事件就走，谁关心谁消费——通知中心、积分服务、风控都可以订阅，发布方不需要知道它们存在。这是三种传输器里唯一纯事件导向的。

## 传输器配置

服务端在 `main.ts` 里挂 RMQ 传输器，客户端在全局 `MicroClientsModule` 里注册（两端配置指向同一个队列 `orders-queue`）：

> 摘自 `./code/NestJS 专题/nest-topics/src/main.ts`（运行：`npm run start`）

```ts
  app.connectMicroservice({
    transport: Transport.RMQ,
    options: {
      urls: [config.get<string>('micro.rmqUrl') ?? 'amqp://127.0.0.1:5673'],
      queue: config.get<string>('micro.rmqQueue') ?? 'orders-queue',
      queueOptions: { durable: false },
      noAck: false,
    },
  });
```

三个参数的含义：

- **`queue`**：消费队列名。RMQ 与 TCP 的一个本质差异是「队列」这个实体——所有订阅该队列的消费者分摊消息（竞争消费），想要广播语义用 RMQ 的 exchange/topic，NestJS 的封装走队列。
- **`durable: false`**：队列不持久化，Broker 重启后队列消失。演示环境够用，生产事件要落盘改成 `durable: true`。
- **`noAck: false`**：手动确认模式——处理器成功返回后 NestJS 才 ack，处理器抛异常消息会被重新投递（配合重试/死信策略）。`noAck: true` 则取出即删，处理器挂了消息就丢了。

## 发布端：emit

支付成功后发事件：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/orders/orders.service.ts`

```ts
    // RabbitMQ 事件：解耦的「支付成功」事件，通知中心等下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
      }),
    );
```

`emit` 是事件模式的发布：没有回包，`Observable` 发完即止，`firstValueFrom` 只是等它进队。与 `send` 的区别在语义上——emit 说「发生了什么」，send 说「帮我做件事」。

为了不依赖「先支付一笔订单」也能验证事件链路，通知模块单独给了一个发布接口：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/notifications/notifications.controller.ts`

```ts
import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Post,
} from '@nestjs/common';
import { ClientProxy, EventPattern, Payload } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { RedisService } from '../redis/redis.service';

export class SendNotificationDto {
  @IsString({ message: '内容必须是字符串' })
  @MinLength(2, { message: '内容至少 2 个字符' })
  @MaxLength(200)
  message: string;
}

// 混合应用下 HTTP 与 RMQ 消费端共处一类：POST 发布事件，@EventPattern 消费事件
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject('NOTIFICATIONS_CLIENT') private readonly rmqClient: ClientProxy,
    private readonly redis: RedisService,
  ) {}

  @Post()
  async publish(@Body() dto: SendNotificationDto) {
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: 0,
        userName: 'demo',
        extra: dto.message,
      }),
    );
    return { published: 'order.paid', message: dto.message };
  }

  // 消费端写入 Redis 的记录，从这里读回来验证闭环
  @Get()
  received(): Promise<string[]> {
    return this.redis.client.lrange('topics:list:notifications', 0, -1);
  }

  // RabbitMQ 消费端：订阅 order.paid 事件，落一条记录到 Redis 便于 curl 验证
  @EventPattern('order.paid')
  async handleOrderPaid(
    @Payload() payload: { orderId: number; userName?: string; extra?: string },
  ) {
    const record = `[RMQ] order.paid 订单 ${payload.orderId} ${
      payload.userName ?? ''
    } ${payload.extra ?? ''}`;
    console.log(record);
    await this.redis.client.lpush(
      'topics:list:notifications',
      `${record} @ ${new Date().toISOString()}`,
    );
    await this.redis.client.ltrim('topics:list:notifications', 0, 19);
  }
}

// 通知存储（文档演示用）：直接操作 Redis 列表
@Injectable()
export class NotificationStore {
  constructor(private readonly redis: RedisService) {}

  async list(): Promise<string[]> {
    return this.redis.client.lrange('topics:list:notifications', 0, -1);
  }
}
```

## 消费端：@EventPattern

`@EventPattern('order.paid')` 与发布端的 pattern 精确匹配（pattern 不是 topic 通配符，NestJS 按 RMQ 队列路由）。消费端做了三件事：console 打日志、记录落到 Redis List（`lpush` + `ltrim` 只留最近 20 条）、无返回值——事件处理不需要回包。

与 TCP 一样，**`@Controller('notifications')` 装饰了这个类**：它同时是 HTTP 控制器（POST/GET）和 RMQ 消费者。混合应用里这两重身份共处一类是常见写法，但 `@Controller()` 的元数据登记不能省——微服务层靠它发现事件处理器。

一个隐性代价要记住：消费端在**启动时**就要连上 RabbitMQ（`connectMicroservice` 阶段建立连接），Broker 不在线时应用启动会挂——本工程开发时验证过这个行为。所以本地跑不起 RabbitMQ 时，`connectMicroservice(RMQ)` 那一段要注释掉。

## 实测

发布一条事件：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"message\":\"支付成功，发货中\"}" http://localhost:3001/notifications
```

```
{"code":0,"data":{"published":"order.paid","message":"支付成功，发货中"},"message":"success"}
```

服务端 console 打出消费日志（事件真正被消费的证明）：

```
[RMQ] order.paid 订单 0 demo 支付成功，发货中
```

读回消费结果：

```bash
curl http://localhost:3001/notifications
```

```
{"code":0,"data":["[RMQ] order.paid 订单 0 demo 支付成功，发货中 @ 2026-12-02T13:30:58.041Z"],"message":"success"}
```

再走一遍真实支付链路：创建订单 13 并支付，支付服务 emit 的 `order.paid`（`orderId: 13, userName: 王五`）同样被通知中心消费：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"王五\",\"productId\":2,\"quantity\":1}" http://localhost:3001/orders
```

```
{"code":0,"data":{"id":13,"userName":"王五","productId":2,"quantity":1,"amount":"199.00","status":0,"createdAt":"2026-12-02T05:30:59.000Z","paidAt":null},"message":"success"}
```

```bash
curl -X POST http://localhost:3001/orders/13/pay
```

```
{"code":0,"data":{"id":13,"userName":"王五","productId":2,"quantity":1,"amount":"199.00","status":1,"createdAt":"2026-12-02T05:30:59.000Z","paidAt":"2026-12-02T13:30:59.111Z"},"message":"success"}
```

```bash
curl http://localhost:3001/notifications
```

```
{"code":0,"data":["[RMQ] order.paid 订单 13 王五  @ 2026-12-02T13:30:59.133Z","[RMQ] order.paid 订单 0 demo 支付成功，发货中 @ 2026-12-02T13:30:58.041Z"],"message":"success"}
```

List 最新的在前（`lpush`），两条记录对应两次发布——一次手动 POST，一次支付触发。同一个事件 pattern，两个入口，一个消费者：这就是「发布方与消费方解耦」的样子——订单服务不知道通知中心的存在，通知中心改逻辑也不需要动订单服务。
