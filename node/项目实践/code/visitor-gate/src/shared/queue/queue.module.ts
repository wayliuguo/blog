import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bull'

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
                password: process.env.REDIS_PASSWORD || undefined
            }
        })
    ]
})
export class QueueModule {}
