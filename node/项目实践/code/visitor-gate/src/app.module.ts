import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { EventEmitterModule } from '@nestjs/event-emitter'

import { ConfigModule } from './config/config.module'
import { DatabaseModule } from './shared/database/database.module'
import { QueueModule } from './shared/queue/queue.module'

import { AuthModule } from './modules/auth/auth.module'
import { UserModule } from './modules/user/user.module'
import { AppointmentModule } from './modules/appointment/appointment.module'
import { CheckinModule } from './modules/checkin/checkin.module'
import { UploadModule } from './modules/upload/upload.module'
import { TasksModule } from './modules/tasks/tasks.module'
import { WsModule } from './modules/ws/ws.module'
import { NotifyClientModule } from './modules/notify/notify-client.module'
import { HealthController } from './health.controller'

/**
 * 全局 Guard 执行顺序（注册顺序即执行顺序）：
 * 1. ThrottlerGuard —— 限流在最外层，把明显异常的流量挡在认证之前
 * 2. JwtAuthGuard（AuthModule 内注册）—— 认证
 * 3. RolesGuard（AuthModule 内注册）—— 授权（依赖 JwtAuthGuard 注入的用户信息）
 */
@Module({
    imports: [
        ConfigModule,
        // 全局限流：每 IP 每分钟 100 次（接口级防刷在预约提交上单独加 @Throttle）
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
        EventEmitterModule.forRoot(), // 进程内事件总线：service 发事件，ws 网关订阅推送
        DatabaseModule,
        QueueModule,
        NotifyClientModule,

        AuthModule,
        UserModule,
        AppointmentModule,
        CheckinModule,
        UploadModule,
        TasksModule,
        WsModule
    ],
    controllers: [HealthController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }]
})
export class AppModule {}
