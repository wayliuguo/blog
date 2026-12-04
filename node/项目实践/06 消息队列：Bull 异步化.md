# 项目实践 06 · 消息队列：Bull 异步化

> 代码逐字来自 `code/visitor-gate/src/shared/queue` 与 `src/modules/tasks/tasks.processor.ts`。本篇回答：哪些事该进 MQ、投递方怎么写、消费方怎么分流、失败怎么重试。底层是 Bull（基于 Redis），通知的实际发送走 TCP 微服务（08 篇展开）。

## 哪些事该进 MQ

本工程三条异步链路全部走同一个队列 `gate-tasks`，靠 job name 分流：

| job name | 触发点 | 内容 |
|----------|--------|------|
| notify-approval | 审批通过/驳回 | 通知接待员工审批结果 |
| notify-checkin | 门卫扫码核销 | 通知接待员工「访客已到场」 |
| notify-reminder | 定时任务扫描 | 30 分钟内开始的预约提醒 |

判断标准（对照 NestJS 专题「Kafka」篇的选型原则）：

- **不阻塞主流程**：审批接口 200 返回时，短信可以还没发——用户不该为短信网关的慢等待买单
- **允许短暂延迟**：通知晚几秒到无所谓；核销状态变更就不行（门卫要立刻看到），那走 WebSocket
- **需要重试**：短信网关抖一下，Bull 自动重试 3 次，比在业务代码里手写重试可靠

## 注册：forRoot 一份，registerQueue 各取所需

```ts
// src/shared/queue/queue.module.ts
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';

/**
 * Bull 全局配置：forRoot 只管 Redis 连接（全应用一份）。
 * 各消费模块用 BullModule.registerQueue({ name: 'gate-tasks' }) 拿队列注入，
 * 同名 registerQueue 复用同一队列。
 */
@Module({
  imports: [
    BullModule.forRoot({
      redis: {
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
        password: process.env.REDIS_PASSWORD || undefined,
      },
    }),
  ],
})
export class QueueModule {}
```

> 踩坑实录：最初把 `registerQueue` 也放进 QueueModule 并 `exports: [BullModule]`，结果业务模块注入队列报 `Nest can't resolve dependencies of the AppointmentService (..., BullQueue_gate-tasks)`。Bull 的队列 provider 必须在**消费模块自己的 imports 里注册**，`forRoot` 的导出不会把队列 provider 一并传递。规则记成：**forRoot 管连接，registerQueue 管队列，谁用谁注册**。

投递方（03/04/05 篇的 Service 里已经出现过）：

```ts
// 以审批结果通知为例（appointment.service.ts）
await this.tasksQueue.add(
  'notify-approval',
  {
    appointmentId: appointment.id,
    action,
    hostId: appointment.hostId,
    visitorName: '访客',
  },
  { attempts: 3, backoff: { type: 'exponential', delay: 1000 } },
);
```

`attempts: 3` + 指数退避（1s → 2s → 4s）：短信网关瞬断时自动恢复，重试耗尽才进 failed 集合（可用 Bull 面板或事件监控）。

## 消费：Processor 按 job name 分流

```ts
// src/modules/tasks/tasks.processor.ts
import { Logger } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { InjectQueue, Processor, Process } from '@nestjs/bull';
import { Job, Queue } from 'bull';
import { firstValueFrom, timeout } from 'rxjs';

/**
 * Bull 消费者：gate-tasks 队列的 job 分流处理。
 * 所有「异步但不急」的事都在这里做：调通知微服务（TCP）发短信/站内信。
 * 失败重试策略由投递方指定（attempts: 3 + 指数退避）。
 */
@Processor('gate-tasks')
@Injectable()
export class TasksProcessor {
  private readonly logger = new Logger(TasksProcessor.name);

  constructor(
    @Inject('NOTIFY_SERVICE') private readonly notifyClient: ClientProxy,
    @InjectQueue('gate-tasks') private readonly tasksQueue: Queue,
  ) {}

  /** 审批结果通知：走 TCP 微服务 */
  @Process('notify-approval')
  async onNotifyApproval(job: Job<{ appointmentId: number; action: string; hostId: number }>) {
    this.logger.log(`审批结果通知: 预约${job.data.appointmentId} ${job.data.action}`);
    await firstValueFrom(
      this.notifyClient
        .send('notify.send', {
          type: 'approval_result',
          userId: job.data.hostId,
          appointmentId: job.data.appointmentId,
          content: `您的预约 ${job.data.appointmentId} 已${job.data.action === 'approve' ? '通过' : '被驳回'}`,
        })
        .pipe(timeout(5000)),
    );
  }

  /** 核销通知：接待员工收到「访客已到场」 */
  @Process('notify-checkin')
  async onNotifyCheckin(job: Job<{ appointmentId: number; hostId: number }>) {
    this.logger.log(`核销通知: 预约${job.data.appointmentId} 已核销`);
    await firstValueFrom(
      this.notifyClient
        .send('notify.send', {
          type: 'visitor_arrived',
          userId: job.data.hostId,
          appointmentId: job.data.appointmentId,
          content: `预约 ${job.data.appointmentId} 的访客已到场签到`,
        })
        .pipe(timeout(5000)),
    );
  }

  /** 到访提醒（定时任务投递，延迟发送） */
  @Process('notify-reminder')
  async onNotifyReminder(
    job: Job<{ appointmentId: number; hostId: number; visitStart: string }>,
  ) {
    this.logger.log(`到访提醒: 预约${job.data.appointmentId}`);
    await firstValueFrom(
      this.notifyClient
        .send('notify.send', {
          type: 'visit_reminder',
          userId: job.data.hostId,
          appointmentId: job.data.appointmentId,
          content: `预约 ${job.data.appointmentId} 将于 ${job.data.visitStart} 开始，请做好接待准备`,
        })
        .pipe(timeout(5000)),
    );
  }
}
```

要点：

- **一个 @Processor 处理一个队列**，@Process 按 job name 路由——队列多了再拆 Processor
- **消费链路的终点是微服务调用**：Processor 只做「取 job → 组消息 → 发给通知服务」，不自己实现短信/站内信——发送细节随渠道变化，独立进程独立演进（08 篇）
- `timeout(5000)`：微服务调用的兜底超时。没有它，TCP 对端挂住会让 Bull job 永远停在 active
- **抛错即重试**：处理器抛出异常，Bull 按 attempts 重试；成功（resolve）才移出队列

## Job 的生命周期

```
add() ──→ waiting ──→ active ──→ completed
              ↑          │
              └── failed ←┘ (重试耗尽)
```

- `waiting`：在 Redis 里排队
- `active`：正在被某个 Processor 处理（处理中进程崩溃，Bull 会把它挪回 waiting 重新投递）
- `failed`：重试耗尽。生产应对：监听 `queue.on('failed', ...)` 接告警，或起一个补偿任务扫 failed 集合人工处理

本工程 e2e 对 MQ 的断言打在链路终点：

```text
✓ 11 审批结果经 MQ+微服务投递到通知服务    ← 通知服务计数接口 approval_result >= 1
✓ 18 到访提醒经定时任务+MQ 投递            ← visit_reminder >= 1
```

审批接口返回成功 → Bull job 被消费 → TCP 消息到达通知服务——中间任何一环失败，计数都不会 +1。

## 什么时候不用 Bull

- **需要 WS 实时刷新的**：直接 EventEmitter2 进程内事件（07 篇），延迟微秒级——Bull 走 Redis 落盘再取，有几十毫秒开销
- **纯进程内、丢了无所谓**：日志、埋点，直接发
- **跨语言/高吞吐**：Bull 只在 Node 生态内；多语言消费者选 RabbitMQ/Kafka（见 NestJS 专题「RabbitMQ」「Kafka」篇的选型对比）

一条经验法则：**先问这条消息「丢了会怎样、延迟会怎样」**——两个答案都宽松，Bull 就是性价比最高的选择（Redis 已经在了，不引入新组件）。

---

下一篇：[07 WebSocket 推送与接口限流](./07%20WebSocket%20推送与接口限流.md)——房间设计、握手鉴权、EventEmitter2 解耦与 throttler。
