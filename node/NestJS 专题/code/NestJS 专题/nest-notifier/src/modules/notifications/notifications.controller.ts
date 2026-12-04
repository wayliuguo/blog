import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import Redis from 'ioredis';

// 独立通知服务消费者：与生产者（nest-gateway）分属两个进程
// 通知记录写进与主工程共用的 Redis（6380），便于 docker exec redis-cli 验证闭环
@Controller()
export class NotificationsController {
  private readonly redis = new Redis({ host: '127.0.0.1', port: 6380 });

  // RabbitMQ 消费端：订阅 order.paid 事件，落一条记录到 Redis 便于验证
  // 无返回值——事件处理不需要回包
  @EventPattern('order.paid')
  async handleOrderPaid(
    @Payload() payload: { orderId: number; userName?: string; extra?: string },
  ) {
    const record = `[notifier] order.paid 订单 ${payload.orderId} ${
      payload.userName ?? ''
    } ${payload.extra ?? ''}`;
    console.log(record);
    await this.redis.lpush(
      'topics:list:notifications',
      `${record} @ ${new Date().toISOString()}`,
    );
    // 只保留最近 20 条，演示环境防止无限膨胀
    await this.redis.ltrim('topics:list:notifications', 0, 19);
  }
}
