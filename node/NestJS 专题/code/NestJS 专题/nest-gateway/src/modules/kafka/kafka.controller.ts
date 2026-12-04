import {
  Controller,
  DefaultValuePipe,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom } from 'rxjs';
import { RedisService } from '../redis/redis.service';

@Controller('kafka')
export class KafkaController {
  constructor(
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientProxy,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  // 灌事件：count 条同属一个 orderId，key 相同 → 全部落同一分区，offset 严格递增
  @Post('events/:orderId')
  async emitEvents(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Query('count', new DefaultValuePipe(5), ParseIntPipe) count: number,
  ) {
    const topic = this.config.get<string>('kafka.topic') ?? 'order-events';
    for (let seq = 1; seq <= count; seq++) {
      // 载荷写成 { key, value }：KafkaRequestSerializer 只把这种形状当 Kafka 消息本体，
      // key 决定分区，value 才是业务数据（普通业务对象不会被误认成消息）
      await lastValueFrom(
        this.kafka.emit(topic, {
          key: String(orderId),
          value: { orderId, seq, at: new Date().toISOString() },
        }),
      );
    }
    return { topic, key: String(orderId), orderId, count };
  }

  // 消费记录由 nest-notifier 写进 Redis（含分区与 offset），这里读回来做闭环验证
  @Get('events')
  async events(
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.redis.client.lrange('topics:list:kafka-events', 0, limit - 1);
  }
}
