import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/entities/order.entity';
import { ShipProcessor } from './ship.processor';
import { QueueService } from './queue.service';

// BullMQ：连接专题专用 Redis（6380），注册发货队列
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
        prefix: config.get<string>('queue.prefix'),
      }),
    }),
    BullModule.registerQueue({ name: 'order-ship' }),
    TypeOrmModule.forFeature([Order]),
  ],
  providers: [
    ShipProcessor,
    QueueService,
    // 给队列起个语义化注入名，业务代码注入 'SHIP_QUEUE' 即可
    { provide: 'SHIP_QUEUE', useExisting: getQueueToken('order-ship') },
  ],
  exports: [QueueService],
})
export class QueueModule {}
