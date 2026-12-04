import { Controller } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import { ScheduleService } from './schedule.service';

@Controller()
export class ScheduleController {
  constructor(private readonly scheduleService: ScheduleService) {}

  // 观察服务端 console 日志 + 这里记录的最近一次执行时间
  @MessagePattern('schedule.lastRuns')
  lastRuns() {
    return this.scheduleService.lastRuns;
  }
}
