import { Controller, Injectable, Logger, Module, Post, UseGuards } from '@nestjs/common'
import { ScheduleModule } from '@nestjs/schedule'
import { BullModule } from '@nestjs/bull'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { Roles } from '../../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { AppointmentCronTask } from './appointment.cron.task'
import { TasksProcessor } from './tasks.processor'
import { NotifyClientModule } from '../notify/notify-client.module'
import { Appointment } from '../appointment/appointment.entity'

/** 管理端手动触发归档：动态任务的演示入口（e2e 用它验证归档逻辑） */
@ApiTags('管理端任务')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/tasks')
export class AdminTasksController {
    constructor(private readonly task: AppointmentCronTask) {}

    @Post('archive-run')
    archiveRun() {
        return this.task.runArchiveNow()
    }
}

/** 任务模块：Cron 注册 + Bull 消费者 + 管理端触发入口 */
@Module({
    imports: [
        ScheduleModule.forRoot(),
        NotifyClientModule,
        TypeOrmModule.forFeature([Appointment]),
        BullModule.registerQueue({ name: 'gate-tasks' })
    ],
    controllers: [AdminTasksController],
    providers: [AppointmentCronTask, TasksProcessor]
})
export class TasksModule {}
