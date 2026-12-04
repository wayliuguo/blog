# BullMQ

- **定位**：基于 Redis 的任务队列，解决单服务内的后台任务——发货、发短信、视频转码。
- **特征**：任务有明确执行者，需要延迟、重试、进度与状态查询；这是它与 RabbitMQ / Kafka 事件语义的分界。
- **不是什么**：不是微服务传输器。跨服务事件见 [RabbitMQ](./RabbitMQ.md)，事件流见 [Kafka](./Kafka.md)。

BullMQ 不需要额外的 Broker（复用 Redis），与 NestJS 的集成由 `@nestjs/bullmq` 完成。

## 模块装配：连接 + 队列注册

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/queue/queue.module.ts`

```ts
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/entities/order.entity';
import { ShipProcessor } from './ship.processor';
import { QueueService } from './queue.service';

// BullMQ：连接专题专用 Redis（6380），注册发货队列
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
        prefix: config.get<string>('queue.prefix'),
      }),
    }),
    BullModule.registerQueue({ name: 'order-ship' }),
    TypeOrmModule.forFeature([Order]),
  ],
  providers: [
    ShipProcessor,
    QueueService,
    // 给队列起个语义化注入名，业务代码注入 'SHIP_QUEUE' 即可
    { provide: 'SHIP_QUEUE', useExisting: getQueueToken('order-ship') },
  ],
  exports: [QueueService],
})
export class QueueModule {}
```

三个装配点：

- **`forRootAsync` 连 Redis**：BullMQ 直接把 Redis 当 Broker 用（任务、状态、结果全存 Redis），`prefix: 'bull:topics'` 让队列键与业务键隔离——redis-cli 扫 `bull:topics:*` 能看到全部队列数据。
- **`registerQueue({ name: 'order-ship' })`** 注册队列，注入令牌是 `getQueueToken('order-ship')` 这个内部格式（`bullmq:order-ship`），不好记也不好看。
- **`useExisting` 起别名**：把内部令牌暴露成语义化的 `'SHIP_QUEUE'`，业务代码 `@Inject('SHIP_QUEUE')` 即可——这是让注入令牌可读的标准手法，避免在业务层出现 `getQueueToken` 这种基础设施细节。

## 生产者：入队支持延迟

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/queue/queue.service.ts`

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';

// 发货队列的生产者：HTTP 层调用 enqueueShip，处理器异步消费
@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(@Inject('SHIP_QUEUE') private readonly shipQueue: Queue) {}

  enqueueShip(orderId: number, delayMs = 0) {
    this.logger.log(`订单 ${orderId} 发货任务入队（延迟 ${delayMs}ms）`);
    return this.shipQueue.add(
      'ship',
      { orderId },
      { delay: delayMs, attempts: 3, backoff: { type: 'fixed', delay: 2000 } },
    );
  }
}
```

| 要素 | 取值 | 作用 |
| --- | --- | --- |
| 任务名 | `'ship'` | 一个队列多种任务，处理器按名字分流 |
| 负载 | `{ orderId }` | 传给处理器的业务数据 |
| 选项 | `delay` / `attempts` / `backoff` | 延迟执行 / 最多重试 3 次 / 失败后隔 2 秒再试 |

失败重试对「调快递接口偶发超时」这类场景是刚需，BullMQ 自动完成。

## 消费者：@Processor 处理器

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/queue/ship.processor.ts`

```ts
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity';

// 发货队列的消费者：任务到来时把订单状态 1（已支付）→ 2（已发货）
@Processor('order-ship')
export class ShipProcessor extends WorkerHost {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
  ) {
    super();
  }

  async process(job: Job<{ orderId: number }>) {
    const orderId = job.data.orderId;
    console.log(
      `[queue] 开始处理发货任务 ${job.id}：订单 ${orderId}（尝试第 ${
        job.attemptsMade + 1
      } 次）`,
    );
    const order = await this.ordersRepo.findOneBy({ id: orderId });
    if (!order) throw new Error(`订单 ${orderId} 不存在`);
    if (order.status !== 1) {
      throw new Error(
        `订单 ${orderId} 状态为 ${order.status}，只有已支付订单能发货`,
      );
    }
    order.status = 2;
    await this.ordersRepo.save(order);
    return { orderId, shippedAt: new Date().toISOString() };
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<{ orderId: number }>) {
    console.log(
      `[queue] 发货任务 ${job.id} 完成：订单 ${job.data.orderId} 已发货`,
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error) {
    console.log(
      `[queue] 发货任务 ${job.id} 失败（第 ${job.attemptsMade} 次）：${err.message}`,
    );
  }
}
```

处理器形态与 TCP/gRPC 完全不同：继承 `WorkerHost`、`@Processor('order-ship')` 对应队列名、业务逻辑写在 `process(job)` 里。三个要点：

- **`process` 抛异常 = 任务失败**，BullMQ 按 `attempts`/`backoff` 自动重试，全失败后任务进 failed 集合并触发 `@OnWorkerEvent('failed')`。重试的入口不是「catch 再入队」，而是把 process 写成「条件不满足就 throw」。
- **`job.attemptsMade + 1`** 是本次尝试序号（attemptsMade 从 0 开始）。
- 处理器也是 Provider，正常注入依赖（订单仓储 `@InjectRepository(Order)`，由上面 `forFeature([Order])` 注册）。

发货入口做前置校验后入队——HTTP 路由在网关（`POST /orders/:id/ship` 转发 `orders.ship`），校验与入队逻辑在订单服务：

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/orders/orders.service.ts`

```ts
  // 发货：投递 BullMQ 任务（支持延迟），队列处理器里改状态
  async ship(id: number, delayMs = 0) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new BizError(404, `订单 ${id} 不存在`);
    if (order.status !== 1)
      throw new BizError(409, `订单 ${id} 未支付，不能发货`);
    const job = await this.queue.enqueueShip(id, delayMs);
    return {
      orderId: id,
      jobId: job.id,
      delayMs,
      tip: '由 BullMQ 异步处理，稍后查询订单状态变为 2',
    };
  }
```

状态机校验（0 待支付 1 已支付 2 已发货 3 已关闭）在同步请求链路里做——立即给用户明确错误；真正发货在队列里异步做。接口快速响应 + 队列慢慢消化，这正是任务队列的价值。

验证：对已支付订单 5（状态 1，支付链路见 [WebSocket](./WebSocket.md)）发起延迟 4 秒的发货：

```bash
curl -X POST "http://localhost:3001/orders/5/ship?delayMs=4000"
```

```
{"code":0,"data":{"orderId":5,"jobId":"2","delayMs":4000,"tip":"由 BullMQ 异步处理，稍后查询订单状态变为 2"},"message":"success"}
```

立即返回的是 `jobId`，不是发货结果——响应在毫秒级完成。订单服务 console 先后打印入队与处理日志：

```
[Nest] 27148 - 2026/12/04 12:19:17 LOG [QueueService] 订单 5 发货任务入队（延迟 4000ms）
[queue] 开始处理发货任务 2：订单 5（尝试第 1 次）
[queue] 发货任务 2 完成：订单 5 已发货
```

4 秒延迟过后任务被消费，订单状态 1 → 2：

```bash
curl http://localhost:3001/orders/5
```

```
{"code":0,"data":{"order":{"id":5,"userName":"王五","productId":2,"quantity":2,"amount":"199.00","status":2,"createdAt":"2026-12-03T20:18:49.000Z","paidAt":"2026-12-04T04:19:04.000Z"},"cacheHit":false},"message":"success"}
```

`status: 2`（已发货）证明任务真实执行了。对未支付订单发货会被同步链路的 409 拦住——新下一单（订单 6）不支付直接请求发货：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"赵六\",\"productId\":2,\"quantity\":1}" http://localhost:3001/orders
```

```
{"code":0,"data":{"id":6,"userName":"赵六","productId":2,"quantity":1,"amount":"99.50","status":0,"createdAt":"2026-12-03T20:19:33.000Z","paidAt":null},"message":"success"}
```

```bash
curl -X POST "http://localhost:3001/orders/6/ship?delayMs=5000"
```

```
{"code":409,"message":"订单 6 未支付，不能发货","timestamp":"2026-12-04T04:19:33.239Z","path":"/orders/6/ship?delayMs=5000"}
```

状态机校验同步返回，任务根本没入队。

用 redis-cli 看 BullMQ 在 Redis 里留下的数据（prefix 生效）：

```bash
docker exec nest-topics-redis redis-cli --scan --pattern 'bull:topics:order-ship:*' | head -5
```

```
bull:topics:order-ship:stalled-check
bull:topics:order-ship:id
bull:topics:order-ship:2
bull:topics:order-ship:events
bull:topics:order-ship:completed
```

任务本体（`:1` / `:2` 这种哈希键）、ID 自增器与 events / completed / stalled-check 辅助键都在这个前缀下，BullMQ 的「Redis 就是 Broker」一目了然。

## RabbitMQ、Kafka 还是 BullMQ

| | RabbitMQ | Kafka | BullMQ |
| --- | --- | --- | --- |
| Broker | 独立 RabbitMQ 服务 | 独立 Kafka 集群 | 复用 Redis |
| 模式 | 服务间事件解耦 | 事件流、可回放 | 应用内任务异步化 |
| 任务能力 | 弱（重试靠配置） | 弱（业务自己实现） | 强（延迟/重试/优先级/速率限制/进度） |
| 典型场景 | 支付成功通知下游 | 日志、流处理、事件回放 | 发货、发短信、视频转码 |

- **经验法则**：跨服务的事件用 RabbitMQ/Kafka，单服务内的重活用 BullMQ。
- **可以共存**：本工程支付事件走 RabbitMQ、发货任务走 BullMQ；Kafka 只是一条对照链路，演示分区有序与 offset 回放，业务事件一条都不走它。
- Kafka 与 RabbitMQ 的取舍见 [Kafka](./Kafka.md)。
