import { Module } from '@nestjs/common';
import { ScheduleProxyController } from './schedule.controller';

@Module({
  controllers: [ScheduleProxyController],
})
export class ScheduleModule {}
