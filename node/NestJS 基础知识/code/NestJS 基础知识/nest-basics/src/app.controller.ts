import { Controller, Get, Inject } from '@nestjs/common';
import { CacheService } from './shared/cache/cache.service';
import { GreetingService } from './demo/greeting/greeting.service';

@Controller()
export class AppController {
  constructor(
    @Inject('GREETING') private readonly greetingService: GreetingService,
    @Inject('APP_META') private readonly meta: { env: string; port: number },
    private readonly cacheService: CacheService,
  ) {}

  @Get()
  getHello(): string {
    return this.greetingService.hello('NestJS');
  }

  @Get('health')
  health(): object {
    return {
      status: 'ok',
      meta: this.meta,
      cache: this.cacheService.describe(),
    };
  }
}
