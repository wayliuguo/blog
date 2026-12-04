import { Controller } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import { CacheDemoService } from './cache-demo.service';

// 缓存演示的消息处理端：网关把 /cache/* 转成这两个 pattern
@Controller()
export class CacheDemoController {
  constructor(private readonly cacheDemo: CacheDemoService) {}

  // 第一次 2 秒+cached:false，之后毫秒级+cached:true
  @MessagePattern('cache.slowReport')
  slowReport() {
    return this.cacheDemo.slowReport();
  }

  @MessagePattern('cache.delReport')
  delReport() {
    return this.cacheDemo.delReport();
  }
}
