import { Global, Injectable, Module } from '@nestjs/common'
import Redis from 'ioredis'

/**
 * 全站唯一的 Redis 客户端封装。
 * 缓存（第 4 篇）、限流（第 5 篇）、队列（第 3 篇，经 BullModule）都走这一个连接配置。
 */
@Injectable()
export class RedisService {
    // 部署篇改造：连接信息全部走环境变量 + 默认值（见 .env.example）
    private readonly client = new Redis({
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
        password: process.env.REDIS_PASSWORD ?? 'redis123'
    })

    /** 拿原始客户端：计数、集合、过期等高级命令直接用它 */
    get raw(): Redis {
        return this.client
    }

    /** 自增序号（房间 ID 用） */
    async incr(key: string): Promise<number> {
        return this.client.incr(key)
    }
}

@Global()
@Module({
    providers: [RedisService],
    exports: [RedisService]
})
export class RedisModule {}
