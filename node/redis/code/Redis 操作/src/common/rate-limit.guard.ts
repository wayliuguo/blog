import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common'
import { RedisService } from '../redis/redis.service'

@Injectable()
export class RateLimitGuard implements CanActivate {
    constructor(private readonly redis: RedisService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest()
        const ip = request.ip || request.socket?.remoteAddress || 'unknown'
        // 演示用：同一 IP 10 秒内最多 3 次
        const allowed = await this.redis.slidingWindow(`rate:${ip}`, 3, 10)
        if (!allowed) {
            throw new HttpException('请求过于频繁，请稍后再试', 429)
        }
        return true
    }
}
