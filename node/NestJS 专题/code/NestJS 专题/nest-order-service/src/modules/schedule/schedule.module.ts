import { Module } from '@nestjs/common';
import { ScheduleModule as NestScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/entities/order.entity';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';

// @nestjs/schedule：注册调度器 + 暴露任务面板
@Module({
  imports: [NestScheduleModule.forRoot(), TypeOrmModule.forFeature([Order])],
  controllers: [ScheduleController],
  providers: [ScheduleService],
})
export class ScheduleModule {}
