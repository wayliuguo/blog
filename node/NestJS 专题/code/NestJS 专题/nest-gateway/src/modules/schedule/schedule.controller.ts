import { Controller, Get, Inject } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { toHttp } from '../../common/rpc-errors';

@Controller('schedule')
export class ScheduleProxyController {
  constructor(@Inject('ORDER_CLIENT') private readonly orders: ClientProxy) {}

  // 任务跑在订单服务进程里：日志要去看 nest-order-service 的控制台，
  // 这里只暴露各任务最近一次执行时间
  @Get('last-runs')
  lastRuns() {
    return toHttp(this.orders.send('schedule.lastRuns', {}));
  }
}
