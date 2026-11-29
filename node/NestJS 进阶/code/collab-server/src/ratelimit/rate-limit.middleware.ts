import { Injectable, NestMiddleware } from '@nestjs/common'
import { NextFunction, Request, Response } from 'express'
import { RateLimitService } from './rate-limit.service'

/**
 * HTTP 侧限流（第 5 篇）：建房接口 POST /rooms 按 IP 固定窗口 10 秒 5 次，
 * 超限直接 429。与 WS 消息限流共用 RateLimitService 的同一个实现。
 */
@Injectable()
export class RoomCreateRateLimitMiddleware implements NestMiddleware {
    constructor(private readonly rateLimit: RateLimitService) {}

    async use(req: Request, res: Response, next: NextFunction): Promise<void> {
        if (req.method !== 'POST') return next() // 只限流建房，GET 一律放行
        const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
        const result = await this.rateLimit.consume(`http-room:${ip}`, 5, 10_000)
        res.setHeader('X-RateLimit-Limit', result.limit)
        res.setHeader('X-RateLimit-Remaining', result.remaining)
        if (!result.allowed) {
            res.status(429).json({
                message: `建房间太频繁了，${Math.ceil(result.resetMs / 1000)} 秒后再试`,
                retryAfterMs: result.resetMs
            })
            return
        }
        next()
    }
}
