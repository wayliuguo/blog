import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'

/**
 * 通知服务客户端：通知拆成独立 TCP 微服务进程（src/notify-service），
 * 主应用只管投递消息，发送细节（短信/站内信/邮件）全在通知服务里。
 */
@Module({
    imports: [
        ClientsModule.register([
            {
                name: 'NOTIFY_SERVICE',
                transport: Transport.TCP,
                options: {
                    host: process.env.NOTIFY_SERVICE_HOST ?? '127.0.0.1',
                    port: Number(process.env.NOTIFY_SERVICE_PORT ?? 28888)
                }
            }
        ])
    ],
    exports: [ClientsModule]
})
export class NotifyClientModule {}
