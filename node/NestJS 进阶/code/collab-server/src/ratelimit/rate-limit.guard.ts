import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common'
import { RateLimitService } from './rate-limit.service'

/**
 * 建房接口限流守卫（第 5 篇）：POST /rooms 按 IP 固定窗口 10 秒 5 次。
 * 用 Nest 的 Guard 抽象而不是 Express 中间件 —— Guard 在 Express / Fastify
 * 两个平台行为完全一致；Express 风格的 res.status()/res.json() 在 Fastify
 * 下不存在（会抛 TypeError 变 500），这是换平台的经典迁移坑（详见 Fastify 篇）。
 */
@Injectable()
export class RoomCreateRateLimitGuard implements CanActivate {
    constructor(private readonly rateLimit: RateLimitService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest()
        if (req.method !== 'POST') return true // 只限流建房，GET 一律放行
        const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown'
        const result = await this.rateLimit.consume(`http-room:${ip}`, 5, 10_000)
        if (!result.allowed) {
            throw new HttpException(`建房间太频繁了，${Math.ceil(result.resetMs / 1000)} 秒后再试`, 429)
        }
        return true
    }
}
