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
var __metadata =
    (this && this.__metadata) ||
    function (k, v) {
        if (typeof Reflect === 'object' && typeof Reflect.metadata === 'function') return Reflect.metadata(k, v)
    }
var AppLogger_1
Object.defineProperty(exports, '__esModule', { value: true })
exports.LoggerModule = exports.LoggingInterceptor = exports.AppLogger = void 0
const common_1 = require('@nestjs/common')
const operators_1 = require('rxjs/operators')
/**
 * 第 8 篇主角：结构化 JSON 日志器。
 * 实现 LoggerService 接口后，app.useLogger() 一步接管 Nest 全部内置日志，
 * 我们自己的服务里注入它（或直接 new Logger(...) 配合）输出同一格式。
 */
let AppLogger = (AppLogger_1 = class AppLogger {
    static setDev(dev) {
        AppLogger_1.isDev = dev
    }
    log(message, context) {
        this.write('info', message, context)
    }
    warn(message, context) {
        this.write('warn', message, context)
    }
    error(message, trace, context) {
        const suffix = trace ? ` | ${trace.split('\n')[0]}` : ''
        this.write('error', `${String(message)}${suffix}`, context)
    }
    write(level, message, context) {
        const line = JSON.stringify({
            ts: new Date().toISOString(),
            level,
            ctx: context ?? 'App',
            msg: typeof message === 'string' ? message : JSON.stringify(message)
        })
        if (level === 'error') console.error(line)
        else if (level === 'warn') console.warn(line)
        else console.log(line)
    }
})
exports.AppLogger = AppLogger
AppLogger.isDev = process.env.NODE_ENV !== 'production'
exports.AppLogger = AppLogger = AppLogger_1 = __decorate([(0, common_1.Injectable)()], AppLogger)
/**
 * HTTP 请求日志拦截器：记录 method、路径、状态码与耗时。
 * 通过 APP_INTERCEPTOR 注册为全局拦截器。
 */
let LoggingInterceptor = class LoggingInterceptor {
    constructor(logger) {
        this.logger = logger
    }
    intercept(context, next) {
        if (context.getType() !== 'http') return next.handle()
        const req = context.switchToHttp().getRequest()
        const start = Date.now()
        return next.handle().pipe(
            (0, operators_1.tap)({
                next: () => {
                    const res = context.switchToHttp().getResponse()
                    this.logger.log(
                        `${req.method} ${req.originalUrl} -> ${res.statusCode} ${Date.now() - start}ms`,
                        'HTTP'
                    )
                },
                error: err => {
                    this.logger.error(
                        `${req.method} ${req.originalUrl} -> ${err.status ?? 500} ${Date.now() - start}ms ${
                            err.message
                        }`,
                        undefined,
                        'HTTP'
                    )
                }
            })
        )
    }
}
exports.LoggingInterceptor = LoggingInterceptor
exports.LoggingInterceptor = LoggingInterceptor = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [AppLogger])],
    LoggingInterceptor
)
let LoggerModule = class LoggerModule {}
exports.LoggerModule = LoggerModule
exports.LoggerModule = LoggerModule = __decorate(
    [
        (0, common_1.Module)({
            providers: [AppLogger]
        })
    ],
    LoggerModule
)
