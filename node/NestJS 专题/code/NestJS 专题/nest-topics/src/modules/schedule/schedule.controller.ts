import { Controller, Get } from '@nestjs/common';
import { ScheduleService } from './schedule.service';

@Controller('schedule')
export class ScheduleController {
  constructor(private readonly scheduleService: ScheduleService) {}

  // 观察服务端 console 日志 + 这里记录的最近一次执行时间
  @Get('last-runs')
  lastRuns() {
    return this.scheduleService.lastRuns;
  }
}
