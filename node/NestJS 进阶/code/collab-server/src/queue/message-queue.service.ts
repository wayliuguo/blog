import { Injectable } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bull'
import { Job, Queue } from 'bull'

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
        return this.queue.add('persist', message, {
            attempts: 3, // 失败最多重试 3 次
            backoff: { type: 'fixed', delay: 1000 }, // 每次隔 1s
            removeOnComplete: 50
        })
    }
}
