import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { MicroserviceOptions, Transport } from '@nestjs/microservices'
import { NotifyServiceModule } from './notify-service.module'

/**
 * 通知服务入口：独立进程。
 * - TCP 微服务（MessagePattern 路由），端口 28888（见 .env NOTIFY_SERVICE_PORT）
 * - 同时挂一个 HTTP 实例暴露 /notify/sent 观测口，方便 e2e 验证
 */
async function bootstrap() {
    const httpApp = await NestFactory.create(NotifyServiceModule)
    const logger = new Logger('NotifyService')

    const port = Number(process.env.NOTIFY_SERVICE_PORT ?? 28888)
    const tcpApp = httpApp.connectMicroservice<MicroserviceOptions>(
        {
            transport: Transport.TCP,
            options: { host: '127.0.0.1', port }
        },
        { inheritAppConfig: true }
    )
    tcpApp.listen().then(() => logger.log(`TCP 微服务已监听: ${port}`))

    const httpPort = Number(process.env.NOTIFY_HTTP_PORT ?? 3102)
    await httpApp.listen(httpPort)
    logger.log(`观测口: http://localhost:${httpPort}/notify/sent`)
}
bootstrap()
