# Kafka

Kafka 是**事件流平台**，不是「更快的 RabbitMQ」。消息按 topic 追加到分区日志，消费者用 offset 自己记录读到哪；读完不删除，可以回放。选型位置见 [微服务](./微服务.md) 的传输层。

本工程给 Kafka 挂了一条**对照链路**：网关 `POST /kafka/events/:orderId` 往 topic `order-events` 灌事件，`nest-notifier` 的 Kafka 消费者进程消费并把「分区 / offset / key」记进 Redis。它不承载业务主流程——支付事件仍走 [RabbitMQ](./RabbitMQ.md)，发货任务仍走 [BullMQ](./BullMQ.md)。留着它只有一个理由：分区有序、消费者组瓜分、offset 回放这三件事在 RabbitMQ 上根本演示不出来，而它们恰恰是 Kafka 的全部差异化价值。

## 消息队列要解决什么

同步调用把下游全部串在用户请求里：下单要等扣库存、发短信、发邮件、加积分全部完成，任何一环慢都拖住响应。异步化的做法是把「必须现在做」和「可以稍后做」拆开：

```
同步调用：下单 → 扣库存 → 发短信 → 发邮件 → 积分（用户等待全部完成）
异步调用：下单 → 消息队列 → 扣库存、发短信、发邮件同时进行（用户只等下单）
```

消息队列的三个核心作用：

| 作用 | 说明 | 类比 |
| --- | --- | --- |
| 异步处理 | 非核心操作异步执行 | 餐厅点完餐后，不用等炒菜 |
| 削峰填谷 | 请求高峰时缓冲，下游按自己的能力消费 | 水库蓄水，防止下游洪灾 |
| 解耦 | 生产者和消费者不直接依赖 | 发布订阅，彼此不需要知道对方 |

RabbitMQ、Kafka、BullMQ 都能做这件事，差别在**消息的语义**：RabbitMQ 是队列（消费后删除），Kafka 是日志（按 offset 保留、可回放），BullMQ 是任务队列（有状态、可延迟重试）。

## Kafka 的核心概念

| 概念 | 说明 |
| --- | --- |
| Producer | 发送消息的应用程序 |
| Consumer | 消费消息的应用程序 |
| Topic | 消息的分类，类似数据库的表 |
| Partition | Topic 的分区，实现并行处理与顺序保证 |
| Offset | 消费者在分区里的读取位置，由消费者组提交 |
| Broker | Kafka 集群中的服务器 |
| Consumer Group | 消费者组，组内消费者分摊分区 |

```
Topic: orders
├── Partition 0  → Consumer Group A (Consumer 1)
├── Partition 1  → Consumer Group A (Consumer 2)
└── Partition 2  → Consumer Group A (Consumer 3)
```

几个容易混淆的点：

- **顺序只在分区内保证**。同一个 key（比如 `orderId`）会被分到同一分区，所以「同一订单的事件有序」；跨分区没有全局顺序。
- **消息不会因为被消费而删除**。Kafka 按 retention（时间或大小）保留消息，消费者只是推进 offset；这是「回放」的基础。
- **消费者组内是分摊，组间是广播**。同一个组里一个分区只会分给一个消费者；换一个 groupId 就能从自己的 offset 重新读全量。
- **并行度上限是分区数**。消费者比分区多，多出来的消费者会空闲；分区数要在建 topic 时规划好（后续增加分区会破坏 key 到分区的映射）。

这四条在下面都能跑出真实输出。

## 与 RabbitMQ、BullMQ 的区别

| 特性 | Kafka | RabbitMQ | BullMQ |
| --- | --- | --- | --- |
| Broker | 独立 Kafka 集群 | 独立 RabbitMQ 服务 | 复用 Redis |
| 消息语义 | 分区日志，offset 保留，可回放 | 队列，ack 后删除 | 任务队列，任务有状态 |
| 消费模型 | 消费者组按 offset 拉取 | 队列推送/拉取，竞争消费 | Worker 领取任务 |
| 顺序 | 分区内有序 | 单队列有序 | 按队列/任务 |
| 吞吐 | 极高（百万级/秒） | 高（万级/秒） | 高（万级/秒，受 Redis 限制） |
| 延迟/重试 | 弱（业务自己实现） | 中（ack + 死信） | 强（delay/attempts/backoff/进度） |
| 典型场景 | 日志、大数据、流处理、事件回放 | 业务事件、任务分发、独立消费者 | 发货、发短信、视频转码等后台任务 |

## 环境：单节点 KRaft 容器

Kafka 3.x 支持 KRaft 模式，自己选主，不再需要 ZooKeeper，单容器就能跑起来：

```bash
docker run -d --name nest-topics-kafka -p 9093:9093 \
  -e KAFKA_NODE_ID=1 \
  -e KAFKA_PROCESS_ROLES=broker,controller \
  -e KAFKA_LISTENERS=PLAINTEXT://:9093,CONTROLLER://:9094 \
  -e KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://127.0.0.1:9093 \
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT \
  -e KAFKA_CONTROLLER_QUORUM_VOTERS=1@localhost:9094 \
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 \
  -e KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0 \
  -e KAFKA_AUTO_CREATE_TOPICS_ENABLE=false \
  apache/kafka:3.9.0
```

三个参数值得单独解释：

- **`KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://127.0.0.1:9093`**：客户端先连 bootstrap 地址，broker 再把这个「对外地址」回给客户端做后续通信。写成容器内网地址（`kafka:9093`）时握手能成、拉元数据就卡死，这是 Docker 跑 Kafka 最常见的坑。
- **`KAFKA_AUTO_CREATE_TOPICS_ENABLE=false`**：刻意关掉自动建 topic。生产环境本来就该关（否则一个拼错的 topic 名会凭空造出垃圾 topic），本工程留着它还有额外作用——下面「混挂传输器」那个坑正是靠它才暴露出来。
- **`KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0`**：新消费者组立刻完成 rebalance，不等迟到成员。演示时不用干等十秒。

宿主端口用 **9093**，避开各类教程默认的 9092。建 topic 时就把分区数定成 3——**分区数是并行度上限，建 topic 时就要规划好**：

```bash
docker exec nest-topics-kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server 127.0.0.1:9093 --create --topic order-events --partitions 3 --replication-factor 1
docker exec nest-topics-kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server 127.0.0.1:9093 --describe --topic order-events
```

```
Created topic order-events.
Topic: order-events	TopicId: 4VbmtdR4ROGJotrdWbQ6SQ	PartitionCount: 3	ReplicationFactor: 1	Configs:
	Topic: order-events	Partition: 0	Leader: 1	Replicas: 1	Isr: 1	Elr:	LastKnownElr:
	Topic: order-events	Partition: 1	Leader: 1	Replicas: 1	Isr: 1	Elr:	LastKnownElr:
	Topic: order-events	Partition: 2	Leader: 1	Replicas: 1	Isr: 1	Elr:	LastKnownElr:
```

单节点所以每个分区的 `Replicas` 只有自己（`Isr` 同步副本也是 1）。Windows Git Bash 下 `/opt/kafka/...` 会被当成路径去转换，需要先 `export MSYS_NO_PATHCONV=1`。

## 生产者：key 决定分区

网关只做生产者，客户端注册在 `ClientsModule` 里，与 TCP / gRPC 客户端同形：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/kafka/kafka.module.ts`（运行：`npm run start`）

```ts
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { KafkaController } from './kafka.controller';

// Kafka 链路只做生产者：事件由网关 emit，消费端在 nest-notifier 进程里
// producerOnlyMode 省掉「回复主题消费者」——emit 是发完即走，不需要 correlationId 回包
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'KAFKA_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.KAFKA,
          options: {
            client: {
              clientId: config.get<string>('kafka.clientId') ?? 'nest-gateway',
              brokers: config.get<string[]>('kafka.brokers') ?? [
                '127.0.0.1:9093',
              ],
            },
            producerOnlyMode: true,
          },
        }),
      },
    ]),
  ],
  controllers: [KafkaController],
})
export class KafkaModule {}
```

`producerOnlyMode: true` 是 Kafka 传输器独有的开关：默认 `ClientKafka` 会额外起一个消费者订阅 `*.reply` 主题（为 `send()` 的请求-应答回包用）。只 `emit` 不发 `send` 时把它打开，省掉一次无用的组注册。

分区键怎么写是这一节的重点：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/kafka/kafka.controller.ts`（运行：`npm run start`）

```ts
  // 灌事件：count 条同属一个 orderId，key 相同 → 全部落同一分区，offset 严格递增
  @Post('events/:orderId')
  async emitEvents(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Query('count', new DefaultValuePipe(5), ParseIntPipe) count: number,
  ) {
    const topic = this.config.get<string>('kafka.topic') ?? 'order-events';
    for (let seq = 1; seq <= count; seq++) {
      // 载荷写成 { key, value }：KafkaRequestSerializer 只把这种形状当 Kafka 消息本体，
      // key 决定分区，value 才是业务数据（普通业务对象不会被误认成消息）
      await lastValueFrom(
        this.kafka.emit(topic, {
          key: String(orderId),
          value: { orderId, seq, at: new Date().toISOString() },
        }),
      );
    }
    return { topic, key: String(orderId), orderId, count };
  }
```

两个容易踩的点：

- **`emit` 返回冷 Observable，不订阅就什么都不发**。这里逐条 `await lastValueFrom(...)`，既保证真的发出去，也保证发送顺序与 `seq` 一致。
- **载荷必须是 `{ key, value }` 这种形状**才能带上分区键。`KafkaRequestSerializer` 的判断规则是：对象的自有键**全部**落在 `key / value / headers / partition / timestamp` 里才当成 Kafka 消息本体，否则整个对象被塞进 `value`。所以 `emit(topic, { orderId, seq })` 只会得到一条没有 key 的消息（分区由轮询决定，同一订单可能落到不同分区，顺序就没了）。

实测：对订单 1 连发 3 条，再对订单 2 连发 2 条。

```bash
curl -X POST "http://localhost:3001/kafka/events/1?count=3"
curl -X POST "http://localhost:3001/kafka/events/2?count=2"
```

```
{"code":0,"data":{"topic":"order-events","key":"1","orderId":1,"count":3},"message":"success"}
{"code":0,"data":{"topic":"order-events","key":"2","orderId":2,"count":2},"message":"success"}
```

消费者进程（下一节）的日志：

```
[notifier-group] kafka order-events 分区0 offset=0 key=1 订单 1 seq=1
[notifier-group] kafka order-events 分区0 offset=1 key=1 订单 1 seq=2
[notifier-group] kafka order-events 分区0 offset=2 key=1 订单 1 seq=3
[notifier-group] kafka order-events 分区2 offset=0 key=2 订单 2 seq=1
[notifier-group] kafka order-events 分区2 offset=1 key=2 订单 2 seq=2
```

`key=1` 的三条全在**分区 0**，offset 0→1→2，`seq` 也是 1→2→3：分区内严格有序。`key=2` 的两条全在**分区 2**，offset 从 0 重新计数——**offset 是分区内的下标，不是 topic 的全局序号**。两个分区之间谁先谁后没有任何保证，这就是「顺序只在分区内保证」的字面意思。

消费记录同样落在 Redis 里，可以走网关读回来：

```bash
curl "http://localhost:3001/kafka/events?limit=10"
```

```
{"code":0,"data":["[notifier-group] kafka order-events 分区2 offset=1 key=2 订单 2 seq=2 @ 2026-12-04T09:12:40.238Z","[notifier-group] kafka order-events 分区2 offset=0 key=2 订单 2 seq=1 @ 2026-12-04T09:12:40.226Z","[notifier-group] kafka order-events 分区0 offset=2 key=1 订单 1 seq=3 @ 2026-12-04T09:12:34.081Z","[notifier-group] kafka order-events 分区0 offset=1 key=1 订单 1 seq=2 @ 2026-12-04T09:12:34.050Z","[notifier-group] kafka order-events 分区0 offset=0 key=1 订单 1 seq=1 @ 2026-12-04T09:12:33.897Z"],"message":"success"}
```

`lpush` 存的是倒序，所以列表头是最后一条。

## 消费者：独立进程与 KafkaContext

消费端放在 `nest-notifier` 里，但**必须是单独的进程**，入口是 `src/kafka-main.ts`：

> 摘自 `./code/NestJS 专题/nest-notifier/src/kafka-main.ts`（运行：`npm run start:kafka`）

```ts
async function bootstrap() {
    // Kafka 消费者：独立进程，同样不挂 HTTP
    // groupId 决定语义——同组瓜分分区，异组各收全量
    const groupId = process.env.KAFKA_GROUP_ID ?? 'notifier-group';
    // fromBeginning 属于 subscribe() 而不是 consumer 构造参数：Nest 用 options.subscribe 透传，
    // 写进 consumer 里不报错但静默失效，新组仍从最新位点开始（本工程踩过）
    const fromBeginning = process.env.KAFKA_FROM_BEGINNING === 'true';

    const app = await NestFactory.createMicroservice<MicroserviceOptions>(
        KafkaAppModule,
        {
            transport: Transport.KAFKA,
            options: {
                client: {
                    clientId: 'nest-notifier',
                    brokers: [process.env.KAFKA_BROKERS ?? '127.0.0.1:9093'],
                },
                consumer: { groupId },
                subscribe: { fromBeginning },
            },
        },
    );
    await app.listen();
    console.log(
        `nest-notifier-kafka: Kafka 消费者已启动 | 127.0.0.1:9093 | topic order-events | group ${groupId}${
            fromBeginning ? ' | fromBeginning=true（从最早 offset 回放）' : ''
        }`,
    );
}
```

**为什么不能和 RabbitMQ 消费者合在一个进程里？** 一开始就是这么写的：`NestFactory.create()` 之后 `connectMicroservice` 两次（RMQ + Kafka），看起来很自然，结果进程直接崩：

```
ERROR [Connection] Response Metadata(key: 3, version: 6) {"timestamp":"2026-12-04T07:18:34.723Z","logger":"kafkajs","broker":"127.0.0.1:9093","clientId":"nest-notifier-server","error":"This server does not host this topic-partition","correlationId":1,"size":195}
KafkaJSProtocolError: This server does not host this topic-partition
    at createErrorFromCode (…/kafkajs/src/protocol/error.js:581:10)
    …
  retriable: true,
  type: 'UNKNOWN_TOPIC_OR_PARTITION',
  code: 3,
```

原因在 `ServerKafka.bindEvents()` 的第一行：

```js
const registeredPatterns = [...this.messageHandlers.keys()];
await this.consumer.subscribe({ ...consumerSubscribeOptions, topics: registeredPatterns });
```

**Kafka 传输器会订阅应用里全部 handler 的 pattern，不区分这个 handler 是给哪个传输器写的**。于是 RMQ 的 `order.paid` 也被当成 Kafka topic 去订阅，而我们关掉了自动建 topic，broker 直接回 `UNKNOWN_TOPIC_OR_PARTITION`。三种解法：给 Kafka 单独一个应用模块 + 单独进程（本工程采用）、把 topic 名和 RMQ pattern 统一命名、或者打开 `KAFKA_AUTO_CREATE_TOPICS_ENABLE`（会凭空多出垃圾 topic）。这不是 Kafka 独有的问题——**一个进程混挂多种传输器时，pattern 空间是共享的**，命名必须全局唯一。

拆开之后 `KafkaAppModule` 只挂 Kafka 的 handler：

> 摘自 `./code/NestJS 专题/nest-notifier/src/kafka/kafka-events.controller.ts`（运行：`npm run start:kafka`）

```ts
// Kafka 消费端：与 RabbitMQ 消费者分属两个进程
// 原因是 ServerKafka 会订阅应用内**全部** handler 的 pattern——混挂时 RMQ 的
// order.paid 也会被当成 topic 去订阅，broker 不自动建 topic 就直接崩
@Controller()
export class KafkaEventsController {
  private readonly redis = new Redis({ host: '127.0.0.1', port: 6380 });

  // @Payload() 是消息 value 反序列化后的业务对象；分区 / offset / key 这些
  // 「事件流」元信息不在 value 里，只能从 KafkaContext 拿
  @EventPattern('order-events')
  async handleOrderEvent(
    @Payload() payload: { orderId: number; seq: number; at: string },
    @Ctx() ctx: KafkaContext,
  ) {
    const message = ctx.getMessage();
    const group = process.env.KAFKA_GROUP_ID ?? 'notifier-group';
    const record = `[${group}] kafka ${ctx.getTopic()} 分区${ctx.getPartition()} offset=${
      message.offset
    } key=${message.key?.toString() ?? ''} 订单 ${payload.orderId} seq=${
      payload.seq
    }`;
    console.log(record);
    await this.redis.lpush(
      'topics:list:kafka-events',
      `${record} @ ${new Date().toISOString()}`,
    );
    // 只保留最近 50 条，演示环境防止无限膨胀
    await this.redis.ltrim('topics:list:kafka-events', 0, 49);
  }
}
```

装饰器与 RabbitMQ 篇完全一样是 `@EventPattern`，差别全在 `@Ctx() ctx: KafkaContext`：`getPartition()` / `getMessage().offset` / `getMessage().key` 这些**流语义的元信息不在 value 里**，只有 Kafka 传输器会给你这个上下文对象。写 Kafka 消费者却不读 `KafkaContext`，等于放弃了它区别于普通队列的全部信息。

启动日志与组分配：

```
nest-notifier-kafka: Kafka 消费者已启动 | 127.0.0.1:9093 | topic order-events | group notifier-group
INFO [ConsumerGroup] Consumer has joined the group {"timestamp":"2026-12-04T09:12:10.093Z","logger":"kafkajs","groupId":"notifier-group-server","memberId":"nest-notifier-server-4fad3239-60cf-4cac-a787-460a25ab0c2a","leaderId":"nest-notifier-server-4fad3239-60cf-4cac-a787-460a25ab0c2a","isLeader":true,"memberAssignment":{"order-events":[0,1,2]},"groupProtocol":"RoundRobinAssigner","duration":5339}
```

注意 Nest 会把 groupId 拼上 `-server` 后缀（`notifier-group` → `notifier-group-server`），用 `kafka-consumer-groups.sh` 查位点时要写全名。一个消费者拿到全部 3 个分区，因为组里只有它一个成员。

## 消费者组：组内瓜分，组间广播

同一个 group 再起第二个进程（`npm run start:kafka`，groupId 相同），触发 rebalance：

```
INFO [ConsumerGroup] Consumer has joined the group {"timestamp":"2026-12-04T09:13:15.297Z","logger":"kafkajs","groupId":"notifier-group-server","memberId":"nest-notifier-server-4fad3239-60cf-4cac-a787-460a25ab0c2a","leaderId":"nest-notifier-server-4fad3239-60cf-4cac-a787-460a25ab0c2a","isLeader":true,"memberAssignment":{"order-events":[0,1]},"groupProtocol":"RoundRobinAssigner","duration":14}
INFO [ConsumerGroup] Consumer has joined the group {"timestamp":"2026-12-04T09:13:15.305Z","logger":"kafkajs","groupId":"notifier-group-server","memberId":"nest-notifier-server-f7ed92d2-a262-49db-a5c4-bc44fecd7691","leaderId":"nest-notifier-server-4fad3239-60cf-4cac-a787-460a25ab0c2a","isLeader":false,"memberAssignment":{"order-events":[2]},"groupProtocol":"RoundRobinAssigner","duration":3823}
```

3 个分区被两个成员分掉：A 拿 `[0,1]`，B 拿 `[2]`。此时对订单 3 连发 4 条：

```bash
curl -X POST "http://localhost:3001/kafka/events/3?count=4"
```

A 的日志里一条都没有，4 条全在 B：

```
[notifier-group] kafka order-events 分区2 offset=2 key=3 订单 3 seq=1
[notifier-group] kafka order-events 分区2 offset=3 key=3 订单 3 seq=2
[notifier-group] kafka order-events 分区2 offset=4 key=3 订单 3 seq=3
[notifier-group] kafka order-events 分区2 offset=5 key=3 订单 3 seq=4
```

这条输出把三件事一次讲清了：

- **组内是分摊不是广播**：一条消息只会被组内一个成员处理，加消费者才能加吞吐。
- **key 决定它归谁**：`key=3` 恒定哈希到分区 2，而分区 2 归 B，所以这个订单的所有事件永远由同一个成员按序处理——这正是「同一订单事件有序」在集群下的落地方式。
- **并行度上限是分区数**：只有 3 个分区，起第 4 个消费者也只能空闲。想扩容必须先加分区，而加分区会改变 key → 分区的映射（历史顺序与新顺序不再连续）。

换一个 groupId（`KAFKA_GROUP_ID=replay-demo`）再启一个进程，它不属于上面那个组，会独立拿到全部 3 个分区——**组间是广播**。

## 回放：offset 与 fromBeginning

新组默认从**最新**位点开始，历史消息读不到；要回放得显式声明 `fromBeginning`（位置在 `subscribe`，见上面的坑）。用一个全新 group 启动：

```bash
KAFKA_GROUP_ID=replay-demo KAFKA_FROM_BEGINNING=true npm run start:kafka
```

它把 topic 里已有的 9 条消息全部重新读了一遍：

```
[replay-demo] kafka order-events 分区2 offset=0 key=2 订单 2 seq=1
[replay-demo] kafka order-events 分区2 offset=1 key=2 订单 2 seq=2
[replay-demo] kafka order-events 分区2 offset=2 key=3 订单 3 seq=1
[replay-demo] kafka order-events 分区2 offset=3 key=3 订单 3 seq=2
[replay-demo] kafka order-events 分区2 offset=4 key=3 订单 3 seq=3
[replay-demo] kafka order-events 分区2 offset=5 key=3 订单 3 seq=4
[replay-demo] kafka order-events 分区0 offset=0 key=1 订单 1 seq=1
[replay-demo] kafka order-events 分区0 offset=1 key=1 订单 1 seq=2
[replay-demo] kafka order-events 分区0 offset=2 key=1 订单 1 seq=3
```

`notifier-group` 早就把这 9 条消费完了，`replay-demo` 依然能全量读到——**消息没有被「消费掉」，被推进的只是各自组的 offset**。这就是 RabbitMQ 做不到的事：队列里的消息 ack 之后就删除了，想重放只能靠生产者重发。真实用途是「新上线一个下游系统，需要把过去三个月的事件重算一遍」和「消费逻辑写错了，修完从某个位点重跑」。

顺序上也能再看一次分区语义：分区 2 的 6 条整体排在分区 0 的 3 条前面，但每个分区内部 offset 依旧递增——**跨分区没有全局顺序**，需要全局有序就只能用 1 个分区（也就放弃了并行）。

## 选型判断

- 需要「消息被消费后删除 + ack + 路由」→ RabbitMQ。
- 需要「按 offset 回放 + 高吞吐 + 分区并行」→ Kafka。
- 只是「单服务内的延迟/重试任务」→ BullMQ。

本工程的选择：支付事件用 RabbitMQ（业务事件、独立通知服务），发货任务用 BullMQ（延迟任务），Kafka 是这条**只用来演示流语义的对照链路**——业务主流程一条都没走它。**不要为了「技术栈齐全」上 Kafka**：多一套 Broker、分区规划、offset 运维与监控，成本远高于一个业务事件队列；等真的出现「需要回放的事件流」或「吞吐成为瓶颈」再引入。上面三段实测就是判断依据——如果你的需求里没有「回放」「分区并行」「同一 key 有序」这三件事，Kafka 带来的只有运维负担。
