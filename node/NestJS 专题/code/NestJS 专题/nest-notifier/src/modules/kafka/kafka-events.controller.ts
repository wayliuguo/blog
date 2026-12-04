import { Controller } from '@nestjs/common';
import {
  Ctx,
  EventPattern,
  KafkaContext,
  Payload,
} from '@nestjs/microservices';
import Redis from 'ioredis';

// Kafka 消费端：与 RabbitMQ 消费者分属两个进程
// 原因是 ServerKafka 会订阅应用内**全部** handler 的 pattern——混挂时 RMQ 的
// order.paid 也会被当成 topic 去订阅，broker 不自动建 topic 就直接崩
@Controller()
export class KafkaEventsController {
  private readonly redis = new Redis({ host: '127.0.0.1', port: 6380 });

  // @Payload() 是消息 value 反序列化后的业务对象；分区 / offset / key 这些
  // 「事件流」元信息不在 value 里，只能从 KafkaContext 拿
  @EventPattern('order-events')
  async handleOrderEvent(
    @Payload() payload: { orderId: number; seq: number; at: string },
    @Ctx() ctx: KafkaContext,
  ) {
    const message = ctx.getMessage();
    const group = process.env.KAFKA_GROUP_ID ?? 'notifier-group';
    const record = `[${group}] kafka ${ctx.getTopic()} 分区${ctx.getPartition()} offset=${
      message.offset
    } key=${message.key?.toString() ?? ''} 订单 ${payload.orderId} seq=${
      payload.seq
    }`;
    console.log(record);
    await this.redis.lpush(
      'topics:list:kafka-events',
      `${record} @ ${new Date().toISOString()}`,
    );
    // 只保留最近 50 条，演示环境防止无限膨胀
    await this.redis.ltrim('topics:list:kafka-events', 0, 49);
  }
}
