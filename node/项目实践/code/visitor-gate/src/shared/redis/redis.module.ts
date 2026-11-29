import { Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common'
import Redis from 'ioredis'

/**
 * ioredis 单例：核销二维码 token 的存取全靠它。
 * ioredis 用法详解见《Redis 操作篇》。
 */
const redis = new Redis({
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined
})

@Injectable()
export class RedisService implements OnModuleDestroy {
    private readonly logger = new Logger(RedisService.name)

    /** 写入核销 token：value = 预约 ID，TTL 由调用方按到访结束时间计算 */
    setex(key: string, ttlSeconds: number, value: string) {
        return redis.setex(key, ttlSeconds, value)
    }

    /** GETDEL（Redis 6.2+）：读取即删除，天然保证一次性 */
    async getdel(key: string): Promise<string | null> {
        return redis.getdel(key)
    }

    get(key: string) {
        return redis.get(key)
    }

    onModuleDestroy() {
        redis.disconnect()
    }
}

@Module({
    providers: [RedisService],
    exports: [RedisService]
})
export class RedisModule {}
