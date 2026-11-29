import { Injectable } from '@nestjs/common'
import { RedisService } from '../redis/redis.module'

export interface RateLimitResult {
    allowed: boolean
    remaining: number
    limit: number
    /** 距离窗口重置还有多少毫秒 */
    resetMs: number
}

/**
 * Redis 固定窗口限流：key 按窗口起点切片（rl:{key}:{windowStart}），
 * 第一次 INCR 时给 key 设窗口时长 + 1s 的过期，窗口滚走后旧计数自动消失。
 * 第 5 篇的主角：WS 消息与 HTTP 接口共用这一个实现。
 */
@Injectable()
export class RateLimitService {
    constructor(private readonly redis: RedisService) {}

    async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
        const now = Date.now()
        const windowStart = Math.floor(now / windowMs) * windowMs
        const bucketKey = `rl:${key}:${windowStart}`

        const count = await this.redis.raw.incr(bucketKey)
        if (count === 1) {
            await this.redis.raw.pexpire(bucketKey, windowMs + 1000)
        }

        return {
            allowed: count <= limit,
            remaining: Math.max(0, limit - count),
            limit,
            resetMs: windowStart + windowMs - now
        }
    }
}
