import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { KafkaController } from './kafka.controller';

// Kafka 链路只做生产者：事件由网关 emit，消费端在 nest-notifier 进程里
// producerOnlyMode 省掉「回复主题消费者」——emit 是发完即走，不需要 correlationId 回包
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'KAFKA_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.KAFKA,
          options: {
            client: {
              clientId: config.get<string>('kafka.clientId') ?? 'nest-gateway',
              brokers: config.get<string[]>('kafka.brokers') ?? [
                '127.0.0.1:9093',
              ],
            },
            producerOnlyMode: true,
          },
        }),
      },
    ]),
  ],
  controllers: [KafkaController],
})
export class KafkaModule {}
