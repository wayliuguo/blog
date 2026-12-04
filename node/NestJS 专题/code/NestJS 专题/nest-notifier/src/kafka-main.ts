import { NestFactory } from '@nestjs/core'
import { MicroserviceOptions, Transport } from '@nestjs/microservices'
import { KafkaAppModule } from './kafka/kafka-app.module'

async function bootstrap() {
    // Kafka 消费者：独立进程，同样不挂 HTTP
    // groupId 决定语义——同组瓜分分区，异组各收全量
    const groupId = process.env.KAFKA_GROUP_ID ?? 'notifier-group'
    // fromBeginning 属于 subscribe() 而不是 consumer 构造参数：Nest 用 options.subscribe 透传，
    // 写进 consumer 里不报错但静默失效，新组仍从最新位点开始（本工程踩过）
    const fromBeginning = process.env.KAFKA_FROM_BEGINNING === 'true'

    const app = await NestFactory.createMicroservice<MicroserviceOptions>(KafkaAppModule, {
        transport: Transport.KAFKA,
        options: {
            client: {
                clientId: 'nest-notifier',
                brokers: [process.env.KAFKA_BROKERS ?? '127.0.0.1:9093']
            },
            consumer: { groupId },
            subscribe: { fromBeginning }
        }
    })
    await app.listen()
    console.log(
        `nest-notifier-kafka: Kafka 消费者已启动 | 127.0.0.1:9093 | topic order-events | group ${groupId}${
            fromBeginning ? ' | fromBeginning=true（从最早 offset 回放）' : ''
        }`
    )
}

void bootstrap()
