import { Controller, Get, UseGuards } from '@nestjs/common'
import { RedisService } from './redis/redis.service'
import { RateLimitGuard } from './common/rate-limit.guard'

@Controller()
export class AppController {
    constructor(private readonly redis: RedisService) {}

    @Get('health')
    async health() {
        return {
            status: 'ok',
            redis: await this.redis.ping()
        }
    }

    // 10 秒内最多 3 次，第 4 次由 Guard 返回 429
    @Get('rate-limit-demo')
    @UseGuards(RateLimitGuard)
    rateLimitDemo() {
        return { message: '限流通过（10s 内最多 3 次）' }
    }
}
