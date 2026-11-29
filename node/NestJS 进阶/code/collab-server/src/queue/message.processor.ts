import { Injectable, Logger } from '@nestjs/common'
import { OnQueueFailed, Process, Processor } from '@nestjs/bull'
import { Job } from 'bull'
import { RedisService } from '../redis/redis.module'
import { PresenceService } from '../ws/presence.service'
import { RoomService } from '../rooms/room.service'
import { ChatMessage } from './message-queue.service'

/**
 * 消费者：持久化消息 + 给离线成员塞离线信箱。
 * 消费慢一点没关系 —— 广播链路根本不经过它。
 */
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
                (job.attemptsMade < (job.opts.attempts ?? 1)
                    ? `，${(job.opts.backoff as { delay: number })?.delay ?? 0}ms 后重试`
                    : '，已达重试上限，进 failed')
        )
    }
}
