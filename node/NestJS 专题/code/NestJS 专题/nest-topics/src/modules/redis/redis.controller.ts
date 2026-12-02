import { Controller, Get, Post } from '@nestjs/common';
import { RedisControllerService } from './redis-controller.service';

@Controller('redis')
export class RedisController {
  constructor(private readonly demo: RedisControllerService) {}

  @Get('string')
  stringDemo() {
    return this.demo.stringDemo();
  }

  @Get('hash')
  hashDemo() {
    return this.demo.hashDemo();
  }

  @Get('list')
  listDemo() {
    return this.demo.listDemo();
  }

  @Get('set')
  setDemo() {
    return this.demo.setDemo();
  }

  @Get('zset')
  zsetDemo() {
    return this.demo.zsetDemo();
  }

  @Post('lock')
  lockDemo() {
    return this.demo.lockDemo();
  }
}
