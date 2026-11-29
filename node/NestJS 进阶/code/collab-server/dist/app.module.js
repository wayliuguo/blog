'use strict'
var __decorate =
    (this && this.__decorate) ||
    function (decorators, target, key, desc) {
        var c = arguments.length,
            r = c < 3 ? target : desc === null ? (desc = Object.getOwnPropertyDescriptor(target, key)) : desc,
            d
        if (typeof Reflect === 'object' && typeof Reflect.decorate === 'function')
            r = Reflect.decorate(decorators, target, key, desc)
        else
            for (var i = decorators.length - 1; i >= 0; i--)
                if ((d = decorators[i])) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r
        return c > 3 && r && Object.defineProperty(target, key, r), r
    }
Object.defineProperty(exports, '__esModule', { value: true })
exports.AppModule = void 0
const common_1 = require('@nestjs/common')
const core_1 = require('@nestjs/core')
const schedule_1 = require('@nestjs/schedule')
const bull_1 = require('@nestjs/bull')
const redis_module_1 = require('./redis/redis.module')
const auth_module_1 = require('./auth/auth.module')
const notify_module_1 = require('./notify/notify.module')
const rooms_module_1 = require('./rooms/rooms.module')
const ws_module_1 = require('./ws/ws.module')
const queue_module_1 = require('./queue/queue.module')
const ratelimit_module_1 = require('./ratelimit/ratelimit.module')
const tasks_module_1 = require('./schedule/tasks.module')
const remote_module_1 = require('./remote/remote.module')
const app_logger_1 = require('./common/app-logger')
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
let AppModule = class AppModule {}
exports.AppModule = AppModule
exports.AppModule = AppModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [
                redis_module_1.RedisModule,
                auth_module_1.AuthModule,
                notify_module_1.NotifyModule,
                rooms_module_1.RoomsModule,
                bull_1.BullModule.forRoot({ redis: { host: '127.0.0.1', port: 6379, password: 'redis123' } }),
                queue_module_1.MessageQueueModule,
                ws_module_1.WsModule,
                ratelimit_module_1.RateLimitModule,
                schedule_1.ScheduleModule.forRoot(),
                tasks_module_1.TasksModule,
                remote_module_1.RemoteModule
            ],
            providers: [
                app_logger_1.AppLogger,
                { provide: core_1.APP_INTERCEPTOR, useClass: app_logger_1.LoggingInterceptor } // 第 8 篇：全局请求日志
            ]
        })
    ],
    AppModule
)
