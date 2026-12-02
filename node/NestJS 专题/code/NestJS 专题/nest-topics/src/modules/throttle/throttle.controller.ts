import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

@Controller('throttle')
export class ThrottleController {
  // 演示路由级限流：每分钟只放行 2 次，第 3 次返回 429
  @Throttle({ default: { ttl: 60000, limit: 2 } })
  @Get('demo')
  demo() {
    return { ok: true, tip: '本接口每分钟只允许 2 次，第 3 次会拿到 429' };
  }
}
