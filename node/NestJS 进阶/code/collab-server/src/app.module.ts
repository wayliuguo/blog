import { Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { ScheduleModule } from '@nestjs/schedule'
import { BullModule } from '@nestjs/bull'
import { RedisModule } from './redis/redis.module'
import { AuthModule } from './auth/auth.module'
import { NotifyModule } from './notify/notify.module'
import { RoomsModule } from './rooms/rooms.module'
import { WsModule } from './ws/ws.module'
import { MessageQueueModule } from './queue/queue.module'
import { RateLimitModule } from './ratelimit/ratelimit.module'
import { TasksModule } from './schedule/tasks.module'
import { RemoteModule } from './remote/remote.module'
import { AppLogger, LoggingInterceptor } from './common/app-logger'

/**
 * 实时协作平台全站装配（8 篇实战收拢后的最终形态）：
 *   RedisModule      —— 全局 Redis 客户端
 *   AuthModule       —— JWT 签发/验签（HTTP 与 WS 共用）
 *   NotifyModule     —— 广播服务（HTTP / WS / 定时任务都能用）
 *   RoomsModule      —— 房间源数据（Redis 持久化）
 *   MessageQueueModule —— Bull 队列（消息持久化 + 离线投递）
 *   WsModule         —— WebSocket 网关 + 在线状态
 *   RateLimitModule  —— Redis 固定窗口限流（WS + HTTP 共用）
 *   TasksModule      —— @nestjs/schedule 定时任务
 *   RemoteModule     —— TCP 微服务拆分演示
 *
 * 横切层全部走 Nest 抽象（Guard / Interceptor），因此本模块可以被
 * Express 入口（main.ts）与 Fastify 入口（main-fastify.ts）原样复用。
 */
@Module({
    imports: [
        RedisModule,
        AuthModule,
        NotifyModule,
        RoomsModule,
        BullModule.forRoot({ redis: { host: '127.0.0.1', port: 6379, password: 'redis123' } }),
        MessageQueueModule,
        WsModule,
        RateLimitModule,
        ScheduleModule.forRoot(),
        TasksModule,
        RemoteModule
    ],
    providers: [
        AppLogger,
        { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor } // 第 8 篇：全局请求日志
    ]
})
export class AppModule {}
