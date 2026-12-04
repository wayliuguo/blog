import { NestFactory } from '@nestjs/core'
import { MicroserviceOptions, Transport } from '@nestjs/microservices'
import { AppModule } from './app.module'

async function bootstrap() {
    // 独立微服务：不走 NestFactory.create（不挂 HTTP），直接 createMicroservice 只监听消息
    // 消费 orders-queue 队列——与生产者（nest-gateway）分属两个进程，独立开发、独立部署、独立上线
    const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
        transport: Transport.RMQ,
        options: {
            urls: [process.env.RMQ_URL ?? 'amqp://127.0.0.1:5673'],
            queue: process.env.RMQ_QUEUE ?? 'orders-queue',
            queueOptions: { durable: false },
            noAck: false
        }
    })
    await app.listen()
    console.log('nest-notifier: 独立通知服务已启动 | RMQ amqp://127.0.0.1:5673 | 消费队列 orders-queue')
}

void bootstrap()
