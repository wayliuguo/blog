# 协作平台 03 消息队列：广播要快，落库可以慢

上一篇结束时，聊天链路还是「广播完就完」，消息没落库、没离线投递。本篇把这条尾巴补上——但**不把它塞进广播链路**：广播是同步的事，慢不得；落库是异步的事，慢得起。搬运工就是 Bull 消息队列，顺带把 `attempts` 重试、队列事件监听、任务失败兜底一次跑给你看。

> 「为什么不用 setTimeout / 直接 await」是本篇第一问。答案：队列给你的是**持久化的任务**——进程崩了任务还在 Redis 里、失败自动重试、任务状态可查（waiting/active/failed）、消费速率天然削峰。setTimeout 一个都给不了。

## 设计：广播与落库分家

```
客户端 ──message──> ChatGateway
                     ├─ ① 同步：NotificationService.emitRoom()   房间内即时可见（毫秒级）
                     └─ ② 异步：MessageQueueService.enqueuePersist()
                                    └─ Bull 队列（Redis）──> MessageProcessor
                                              ├─ 消息写入房间历史（lpush + ltrim 留 100 条）
                                              └─ 离线成员塞离线信箱（sadd mailbox:{uid}）
```

两条链路的失败互不牵连：**② 挂了①照样到达**（用户看到的聊天不卡），②由重试机制自己兜底。这就是「削峰」之外队列最朴素的价值——把「必须快」和「必须可靠」拆到两条链路上。

## 生产者：任务带重试策略入队

```ts
export interface ChatMessage {
    roomId: string
    from: number
    fromName: string
    content: string
    ts: number
}

/**
 * 生产者：WS 网关收到消息后除了同步广播，再丢一条进队列做异步的
 * 持久化与离线投递 —— 广播要快，落库可以慢。
 */
@Injectable()
export class MessageQueueService {
    constructor(@InjectQueue('chat-messages') private readonly queue: Queue) {}

    async enqueuePersist(message: ChatMessage): Promise<Job<ChatMessage>> {
        return this.queue.add(
            'persist',
            message,
            {
                attempts: 3, // 失败最多重试 3 次
                backoff: { type: 'fixed', delay: 1000 }, // 每次隔 1s
                removeOnComplete: 50
            }
        )
    }
}
```

- `@InjectQueue('chat-messages')` 拿到队列句柄——令牌由 `BullModule.registerQueue({ name: 'chat-messages' })` 生成（模块装配见文末）。
- `attempts: 3` + `backoff` 是任务的**自动重试策略**：第一次失败隔 1 秒重试，最多三次，全失败进 `failed` 列表（数据不丢，可人工重跑）。
- `removeOnComplete: 50` 只保留最近 50 条成功记录，防止 Redis 被历史任务撑爆。

## 消费者：持久化 + 离线信箱 + 失败留痕

```ts
@Processor('chat-messages')
@Injectable()
export class MessageProcessor {
    private readonly logger = new Logger(MessageProcessor.name)

    constructor(
        private readonly redis: RedisService,
        private readonly rooms: RoomService,
        private readonly presence: PresenceService
    ) {}

    @Process('persist')
    async handlePersist(job: Job<ChatMessage>): Promise<void> {
        const msg = job.data
        // 演示重试机制：内容以 boom 开头的消息必失败，attempts=3 会跑满三次
        if (msg.content.startsWith('boom')) {
            throw new Error(`模拟存储故障：job ${job.id} 第 ${job.attemptsMade + 1} 次尝试失败`)
        }

        await this.rooms.appendMessage(msg.roomId, {
            id: job.id,
            from: msg.from,
            fromName: msg.fromName,
            content: msg.content,
            ts: msg.ts
        })

        // 离线信箱：房间成员里当前不在线的，给他们的信箱塞一条待拉取标记
        const memberIds = await this.rooms.getMembers(msg.roomId)
        const offline = memberIds.filter(uid => !this.presence.isOnline(Number(uid)))
        for (const uid of offline) {
            await this.redis.raw.sadd(`mailbox:${uid}`, `${msg.roomId}:${job.id}`)
        }
        this.logger.log(`消息 ${job.id} 已落库，离线投递 ${offline.length} 人（成员 ${memberIds.length}）`)
    }

    /** 队列事件监听：每次失败（含将重试的中间失败）都留痕 */
    @OnQueueFailed()
    onFailed(job: Job<ChatMessage>, err: Error): void {
        this.logger.error(
            `任务 ${job.id}（${job.name}）第 ${job.attemptsMade} 次尝试失败：${err.message}` +
            (job.attemptsMade < (job.opts.attempts ?? 1) ? `，${(job.opts.backoff as { delay: number })?.delay ?? 0}ms 后重试` : '，已达重试上限，进 failed')
        )
    }
}
```

要点：

- **`@Processor('chat-messages')` + `@Process('persist')`** 把类注册成队列消费者；任务名对应生产者 `add('persist', ...)`。一个队列可以挂多个 `@Process` 名字各管一类任务。
- **抛异常 = 任务失败**。bull 捕获后按 `attempts/backoff` 自动重试——所以「重试」不需要你写任何循环，把「什么算失败」定义清楚（抛错）就够了。
- **`@OnQueueFailed()` 监听失败事件**：中间失败（还会重试）和最终失败都留痕。没有它，任务静默失败你只能去 Redis 里翻。
- 离线判定复用 01 篇的 `PresenceService` 和 02 篇的房间成员集合——这就是模块图提前画无环的回报：消费者可以直接组装已有积木。

## 模块装配：forRoot 一份，队列注册一处

```
AppModule
  └─ BullModule.forRoot({ redis: { host, port, password } })   全站一份连接配置
       └─ MessageQueueModule
            ├─ BullModule.registerQueue({ name: 'chat-messages' })   生成注入令牌
            ├─ providers: [MessageQueueService(生产者), MessageProcessor(消费者)]
            └─ imports: [RoomsModule, PresenceModule]               消费者要用的积木
```

`forRoot` 放 `app.module.ts`、`registerQueue` 放队列模块自己的 imports——**同一个模块里两步都做也行**，但 forRoot 是全局配置，放根模块更符合「一处配置处处可用」的心智。

## e2e：落库与重试的真实运行记录

`node e2e/e2e.js 03`：

```
=== 场景 03：消息队列（广播旁路落库 / 失败重试）===
  PASS  消息经队列落库  [共 14 条]
  PASS  失败任务按 attempts 重试后进 failed  [failed 1 -> 2]

========== e2e 结果：2/2 通过，用时 6.6s ==========
```

- 第一步：客户端发消息，等 1.5 秒读 `GET /rooms/r1/messages`——消息历史由消费者写入，HTTP 读侧能查到，证明队列链路闭环。
- 第二步：发一条 `boom` 消息，等 4.5 秒读 `GET /queue/stats`——`failed` 计数 +1，证明三次重试全跑完。

`@OnQueueFailed` 留下的失败日志（真实输出，1 秒间隔的重试节奏看得一清二楚）：

```
{"ts":"2026-11-28T18:08:31.299Z","level":"error","ctx":"MessageProcessor","msg":"任务 34（persist）第 1 次尝试失败：模拟存储故障：job 34 第 1 次尝试失败，1000ms 后重试"}
{"ts":"2026-11-28T18:08:32.306Z","level":"error","ctx":"MessageProcessor","msg":"任务 34（persist）第 2 次尝试失败：模拟存储故障：job 34 第 2 次尝试失败，1000ms 后重试"}
{"ts":"2026-11-28T18:08:33.321Z","level":"error","ctx":"MessageProcessor","msg":"任务 34（persist）第 3 次尝试失败：模拟存储故障：job 34 第 3 次尝试失败，已达重试上限，进 failed"}
```

正常路径的落库日志（离线投递人数取决于房间成员在线情况）：

```
{"ts":"2026-11-28T18:07:15.718Z","level":"info","ctx":"MessageProcessor","msg":"消息 31 已落库，离线投递 1 人（成员 2）"}
```

## 什么时候该上队列

| 场景 | 用不用队列 |
| --- | --- |
| 聊天广播、位置同步 | **不用**——用户在等实时结果，延迟 100ms 都是事故 |
| 消息落库、通知推送、报表生成 | **用**——用户不等它，可靠性要求高 |
| 发验证码、支付成功后发货 | **用**——失败要重试、要留痕、要可补偿 |
| 简单的一次性延迟动作 | `setTimeout` 就够——别为用一个锤子造一个钉子 |

一句话判断：**「这件事失败了要不要重试？」要 → 队列；「这件事用户在等吗？」等 → 同步。两个都要 → 广播 + 队列双链路（本篇的做法）。**

## 小结

- 队列的本质是「持久化 + 重试 + 可观测」的任务容器；广播链路和落库链路分家，失败互不牵连。
- 生产者用 `attempts/backoff` 声明重试策略，消费者抛错即失败——重试循环由 bull 托管。
- `@OnQueueFailed()` 把每次失败留痕，中间失败与最终失败可区分；`/queue/stats` 暴露 waiting/active/completed/failed 计数。
- 模块装配：`forRoot` 全站一份，`registerQueue` 一处注册，消费者模块 import 自己需要的业务积木。

下一篇：房间详情接口越来越慢——把聚合结果缓存进 Redis，用 Cache Aside + 写路径失效，把「缓存三问」（缓存什么、何时失效、如何兜底）逐个回答。
