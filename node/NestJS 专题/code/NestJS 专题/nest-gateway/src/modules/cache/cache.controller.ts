import { Controller, Delete, Get, Inject } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { toHttp } from '../../common/rpc-errors';

// 缓存演示的数据与逻辑都在订单服务里，网关只转发
@Controller('cache')
export class CacheProxyController {
  constructor(@Inject('ORDER_CLIENT') private readonly orders: ClientProxy) {}

  // 第一次 2 秒+cached:false，之后毫秒级+cached:true
  @Get('slow-report')
  slowReport() {
    return toHttp(this.orders.send('cache.slowReport', {}));
  }

  @Delete('slow-report')
  delReport() {
    return toHttp(this.orders.send('cache.delReport', {}));
  }
}
