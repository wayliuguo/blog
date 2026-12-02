import { Controller, Delete, Get } from '@nestjs/common';
import { CacheDemoService } from './cache-demo.service';

@Controller('cache')
export class CacheDemoController {
  constructor(private readonly cacheDemo: CacheDemoService) {}

  // 第一次 2 秒+cached:false，之后毫秒级+cached:true
  @Get('slow-report')
  slowReport() {
    return this.cacheDemo.slowReport();
  }

  @Delete('slow-report')
  delReport() {
    return this.cacheDemo.delReport();
  }
}
