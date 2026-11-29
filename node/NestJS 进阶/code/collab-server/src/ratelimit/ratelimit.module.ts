import { Controller, Get, Module } from '@nestjs/common'
import { RateLimitService } from './rate-limit.service'

@Controller('ratelimit')
export class RateLimitDemoController {
    constructor(private readonly rateLimit: RateLimitService) {}

    /** 演示 Redis 固定窗口的返回结构（第 5 篇正文展开） */
    @Get('probe')
    async probe() {
        return this.rateLimit.consume('probe:demo', 3, 10_000)
    }
}

@Module({
    controllers: [RateLimitDemoController],
    providers: [RateLimitService],
    exports: [RateLimitService]
})
export class RateLimitModule {}
