import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Post,
} from '@nestjs/common';
import { ClientProxy, EventPattern, Payload } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { RedisService } from '../redis/redis.service';

export class SendNotificationDto {
  @IsString({ message: '内容必须是字符串' })
  @MinLength(2, { message: '内容至少 2 个字符' })
  @MaxLength(200)
  message: string;
}

// 混合应用下 HTTP 与 RMQ 消费端共处一类：POST 发布事件，@EventPattern 消费事件
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject('NOTIFICATIONS_CLIENT') private readonly rmqClient: ClientProxy,
    private readonly redis: RedisService,
  ) {}

  @Post()
  async publish(@Body() dto: SendNotificationDto) {
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: 0,
        userName: 'demo',
        extra: dto.message,
      }),
    );
    return { published: 'order.paid', message: dto.message };
  }

  // 消费端写入 Redis 的记录，从这里读回来验证闭环
  @Get()
  received(): Promise<string[]> {
    return this.redis.client.lrange('topics:list:notifications', 0, -1);
  }

  // RabbitMQ 消费端：订阅 order.paid 事件，落一条记录到 Redis 便于 curl 验证
  @EventPattern('order.paid')
  async handleOrderPaid(
    @Payload() payload: { orderId: number; userName?: string; extra?: string },
  ) {
    const record = `[RMQ] order.paid 订单 ${payload.orderId} ${
      payload.userName ?? ''
    } ${payload.extra ?? ''}`;
    console.log(record);
    await this.redis.client.lpush(
      'topics:list:notifications',
      `${record} @ ${new Date().toISOString()}`,
    );
    await this.redis.client.ltrim('topics:list:notifications', 0, 19);
  }
}

// 通知存储（文档演示用）：直接操作 Redis 列表
@Injectable()
export class NotificationStore {
  constructor(private readonly redis: RedisService) {}

  async list(): Promise<string[]> {
    return this.redis.client.lrange('topics:list:notifications', 0, -1);
  }
}
