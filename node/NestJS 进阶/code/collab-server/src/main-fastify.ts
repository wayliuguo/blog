import { ValidationPipe } from '@nestjs/common'
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { AppLogger } from './common/app-logger'
import { RateLimitService } from './ratelimit/rate-limit.service'

/**
 * 同一份 AppModule，换成 Fastify 平台（对照 main.ts 的 Express 版）。
 * 业务代码零改动：网关、队列、定时任务、微服务、限流全部照常工作。
 *
 * 运行：node dist/main-fastify.js（HTTP 3101 / TCP 3201）
 */
async function bootstrap() {
    const app = await NestFactory.create<NestFastifyApplication>(
        AppModule,
        new FastifyAdapter({
            trustProxy: true, // 反向代理后取真实 IP（限流中间件按 IP 计数，依赖这一行）
            bodyLimit: 1024 * 1024 // 请求体上限 1MB
        }),
        { bufferLogs: true }
    )
    app.useLogger(app.get(AppLogger))
    app.flushLogs()

    // ValidationPipe 在 Fastify 下照常可用（装饰器校验与平台无关）
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }))

    // 微服务通道与 Express 版完全一致（与 HTTP 平台无关）
    const { Transport } = await import('@nestjs/microservices')
    app.connectMicroservice({
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: 3202 }
    })
    await app.startAllMicroservices()

    await app.listen(3101, '127.0.0.1')
    app.get(AppLogger).log('Fastify: HTTP=3101 / TCP=3202 已就绪', 'Bootstrap')
}

void bootstrap()
