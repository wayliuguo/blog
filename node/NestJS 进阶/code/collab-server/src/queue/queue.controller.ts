import { Controller, Get } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bull'
import { Job, Queue } from 'bull'

/** 队列健康度：第 3 篇 e2e 用来观察 completed/failed 计数 */
@Controller('queue')
export class QueueController {
    constructor(@InjectQueue('chat-messages') private readonly queue: Queue) {}

    @Get('stats')
    async stats(): Promise<Record<string, number>> {
        const counts = await this.queue.getJobCounts()
        return { ...counts }
    }
}
