import { Module } from '@nestjs/common';
import { KafkaEventsController } from './kafka-events.controller';

// Kafka 消费者的独立应用：只挂 Kafka 的 handler
// 与 AppModule（RabbitMQ）分开，是为了让 ServerKafka 订阅到的 pattern 只有 Kafka 的
@Module({
  controllers: [KafkaEventsController],
})
export class KafkaAppModule {}
