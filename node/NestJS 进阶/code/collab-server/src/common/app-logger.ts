import { CallHandler, ExecutionContext, Injectable, LoggerService, Module, NestInterceptor } from '@nestjs/common'
import { Observable } from 'rxjs'
import { tap } from 'rxjs/operators'

/**
 * 第 8 篇主角：结构化 JSON 日志器。
 * 实现 LoggerService 接口后，app.useLogger() 一步接管 Nest 全部内置日志，
 * 我们自己的服务里注入它（或直接 new Logger(...) 配合）输出同一格式。
 */
@Injectable()
export class AppLogger implements LoggerService {
    private static isDev = process.env.NODE_ENV !== 'production'

    static setDev(dev: boolean): void {
        AppLogger.isDev = dev
    }

    log(message: unknown, context?: string): void {
        this.write('info', message, context)
    }

    warn(message: unknown, context?: string): void {
        this.write('warn', message, context)
    }

    error(message: unknown, trace?: string, context?: string): void {
        const suffix = trace ? ` | ${trace.split('\n')[0]}` : ''
        this.write('error', `${String(message)}${suffix}`, context)
    }

    private write(level: 'info' | 'warn' | 'error', message: unknown, context?: string): void {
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
}

/**
 * HTTP 请求日志拦截器：记录 method、路径、状态码与耗时。
 * 通过 APP_INTERCEPTOR 注册为全局拦截器。
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
    constructor(private readonly logger: AppLogger) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        if (context.getType() !== 'http') return next.handle()
        const req = context.switchToHttp().getRequest()
        const start = Date.now()
        return next.handle().pipe(
            tap({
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

@Module({
    providers: [AppLogger]
})
export class LoggerModule {}
