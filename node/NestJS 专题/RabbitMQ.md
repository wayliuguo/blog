# RabbitMQ

RabbitMQ 是异步事件传输器：发布方 `emit` 一个事件就走，谁关心谁消费——通知、积分、风控都可以订阅，发布方不需要知道它们存在。选型位置见 [微服务](./微服务.md) 的通信模型与传输层。本工程的「支付成功」事件走 RabbitMQ，消费端是独立部署的 `nest-notifier` 进程，这是本组里唯一真正跨进程的一条链路。

## 发布端：emit

支付成功后发事件：

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/orders/orders.service.ts`

```ts
    // RabbitMQ 事件：解耦的「支付成功」事件，下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
        paidAt: order.paidAt,
      }),
    );
```

`emit` 是事件模式的发布：没有回包，`Observable` 发完即止，`firstValueFrom` 只是等它进队。与 `send` 的区别在语义上——emit 说「发生了什么」，send 说「帮我做件事」。

## 独立消费端：createMicroservice + @EventPattern

消费端不在订单服务里——它是一个**真正独立部署的服务** `nest-notifier`（独立 package.json、独立构建、独立启动），用 `createMicroservice` 启动，只做一件事：消费 `order.paid`。

启动配置（只挂消息传输，不挂 HTTP）：

> 摘自 `./code/NestJS 专题/nest-notifier/src/main.ts`（运行：`cd code/NestJS 专题/nest-notifier && npm run start`）

```ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
    // 独立微服务：不走 NestFactory.create（不挂 HTTP），直接 createMicroservice 只监听消息
    // 消费 orders-queue 队列——与生产者（nest-gateway）分属两个进程，独立开发、独立部署、独立上线
    const app = await NestFactory.createMicroservice<MicroserviceOptions>(
        AppModule,
        {
            transport: Transport.RMQ,
            options: {
                urls: [process.env.RMQ_URL ?? 'amqp://127.0.0.1:5673'],
                queue: process.env.RMQ_QUEUE ?? 'orders-queue',
                queueOptions: { durable: false },
                noAck: false,
            },
        },
    );
    await app.listen();
    console.log(
        'nest-notifier: 独立通知服务已启动 | RMQ amqp://127.0.0.1:5673 | 消费队列 orders-queue',
    );
}

void bootstrap();
```

消费者本身：

> 摘自 `./code/NestJS 专题/nest-notifier/src/notifications/notifications.controller.ts`

```ts
import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import Redis from 'ioredis';

// 独立通知服务消费者：与生产者（nest-gateway）分属两个进程
// 通知记录写进与主工程共用的 Redis（6380），便于 docker exec redis-cli 验证闭环
@Controller()
export class NotificationsController {
  private readonly redis = new Redis({ host: '127.0.0.1', port: 6380 });

  // RabbitMQ 消费端：订阅 order.paid 事件，落一条记录到 Redis 便于验证
  // 无返回值——事件处理不需要回包
  @EventPattern('order.paid')
  async handleOrderPaid(
    @Payload() payload: { orderId: number; userName?: string; extra?: string },
  ) {
    const record = `[notifier] order.paid 订单 ${payload.orderId} ${
      payload.userName ?? ''
    } ${payload.extra ?? ''}`;
    console.log(record);
    await this.redis.lpush(
      'topics:list:notifications',
      `${record} @ ${new Date().toISOString()}`,
    );
    // 只保留最近 20 条，演示环境防止无限膨胀
    await this.redis.ltrim('topics:list:notifications', 0, 19);
  }
}
```

`@EventPattern('order.paid')` 与发布端的 pattern 精确匹配（pattern 不是 topic 通配符，NestJS 按 RMQ 队列路由）。消费端做了三件事：console 打日志、记录落到 Redis List（`lpush` + `ltrim` 只留最近 20 条）、无返回值——事件处理不需要回包。

**为什么消费端要拆出去**：同一个队列挂多个消费者是**竞争消费**——每条消息只被其中一个处理。如果通知消费逻辑留在订单服务、独立服务也消费同一队列，事件会随机落进其中一个进程，谁也无法收到完整消息。拆出去还有真实收益：通知服务的发布节奏、技术栈、故障域与订单服务彻底解耦——这正是「独立开发、独立部署、独立上线」。

验证跨进程闭环，把链路上的服务都跑起来（下单要经库存服务预占，多个终端）：

```bash
cd "code/NestJS 专题/nest-gateway" && npm run start           # 网关：唯一 HTTP 入口
cd "code/NestJS 专题/nest-order-service" && npm run start     # 生产者：支付成功后 emit order.paid
cd "code/NestJS 专题/nest-inventory-service" && npm run start # 库存服务：下单时 gRPC 预占
cd "code/NestJS 专题/nest-notifier" && npm run start          # 消费者：独立通知服务
```

各服务的启动日志：

```
nest-gateway: HTTP/WS http://localhost:3001 → orders tcp:4001 | products tcp:50052 | inventory grpc:127.0.0.1:50051
nest-order-service: TCP :4001 | DB nest_orders | 库存经 gRPC 调 nest-inventory-service | order.paid → RabbitMQ
nest-notifier: 独立通知服务已启动 | RMQ amqp://127.0.0.1:5673 | 消费队列 orders-queue
```

第一步，造一笔待支付订单：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"王五\",\"productId\":2,\"quantity\":1}" http://localhost:3001/orders
```

```
{"code":0,"data":{"id":4,"userName":"王五","productId":2,"quantity":1,"amount":"99.50","status":0,"createdAt":"2026-12-03T20:18:34.000Z","paidAt":null},"message":"success"}
```

第二步，支付触发 `emit('order.paid')`：

```bash
curl -X POST http://localhost:3001/orders/4/pay
```

```
{"code":0,"data":{"id":4,"userName":"王五","productId":2,"quantity":1,"amount":"99.50","status":1,"createdAt":"2026-12-03T20:18:34.000Z","paidAt":"2026-12-04T04:18:40.871Z"},"message":"success"}
```

第三步，看**独立服务**的 console——事件跨进程到达：

```
[notifier] order.paid 订单 4 王五 
```

第四步，读 Redis 里的消费记录（消费端写入的）：

```bash
docker exec nest-topics-redis redis-cli lrange topics:list:notifications 0 0
```

```
[notifier] order.paid 订单 4 王五  @ 2026-12-04T04:18:40.908Z
```

完整链路：`POST /orders/4/pay`（网关收请求）→ 订单服务 `rmqClient.emit('order.paid')` → RabbitMQ :5673 → **另一个进程** nest-notifier 的 `@EventPattern('order.paid')` → console + Redis。订单服务不知道通知服务的存在，通知服务改逻辑、重启、换机器都不需要动订单服务一行代码——这就是「独立开发、独立部署」的微服务。

## 队列参数：queue / durable / noAck

RMQ 服务端配置的三个参数含义：

- **`queue`**：消费队列名。RMQ 与 TCP 的一个本质差异是「队列」这个实体——所有订阅该队列的消费者分摊消息（竞争消费），想要广播语义用 RMQ 的 exchange/topic，NestJS 的封装走队列。
- **`durable: false`**：队列不持久化，Broker 重启后队列消失。演示环境够用，生产事件要落盘改成 `durable: true`。
- **`noAck: false`**：手动确认模式——处理器成功返回后 NestJS 才 ack，处理器抛异常消息会被重新投递（配合重试/死信策略）。`noAck: true` 则取出即删，处理器挂了消息就丢了。

一个隐性代价要记住：消费端在**启动时**就要连上 RabbitMQ（`createMicroservice` 阶段建立连接），Broker 不在线时应用启动会挂——上面第三步的日志能出现，前提就是 RabbitMQ 容器已在 5673 上运行。

## 竞争消费与使用边界

- **竞争消费**：同一个队列挂多个消费者，消息被分摊而不是复制。要广播给多个服务，用 exchange/topic 或让每个服务用自己的队列。
- **启动依赖**：消费端启动时就要连 Broker，RabbitMQ 不在线会启动失败；生产要做健康检查、重连与告警。
- **幂等**：ack 重投、网络重试都可能让同一条事件到达两次，消费者按 `orderId` 等业务键去重，不要假设「只消费一次」。
- **持久化**：`durable: false` + `noAck: false` 是演示配置；生产按「队列持久 + 消息持久 + 手动 ack」配，并规划死信队列。

## RabbitMQ、Kafka 还是 BullMQ

| | RabbitMQ | Kafka | BullMQ |
| --- | --- | --- | --- |
| Broker | 独立 RabbitMQ 服务 | 独立 Kafka 集群 | 复用 Redis |
| 语义 | 队列 + ack，消费后删除 | 分区日志 + offset，可回放 | 任务队列，支持延迟/重试/进度 |
| 典型场景 | 业务事件、任务分发、独立消费者 | 高吞吐事件流、日志、流处理 | 单服务内后台任务 |
| 本工程 | 支付成功通知 | 事件流对照链路（演示分区与回放） | 发货任务 |

经验法则：**跨服务的事件用 RabbitMQ/Kafka，单服务内的重活用 BullMQ**。RabbitMQ 与 Kafka 的选择看「要不要回放/吞吐」：业务事件、需要 ack 与路由选 RabbitMQ；日志、流处理、需要按 offset 重放选 Kafka（见 [Kafka](./Kafka.md)）。
