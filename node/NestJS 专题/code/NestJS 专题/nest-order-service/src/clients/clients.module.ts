import { Global, Module } from '@nestjs/common';
import {
  ClientsModule as NestClientsModule,
  Transport,
} from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { join } from 'node:path';

// 订单服务的下游客户端：库存走 gRPC（同步，要结果），支付事件走 RabbitMQ（异步，不要结果）
// registerAsync 的每个条目单独给 useFactory/inject，地址全部来自 ConfigService
@Global()
@Module({
  imports: [
    NestClientsModule.registerAsync([
      {
        name: 'INVENTORY_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            package: 'inventory',
            protoPath: join(__dirname, 'inventory.proto'),
            url:
              config.get<string>('micro.inventoryGrpcUrl') ?? '127.0.0.1:50051',
          },
        }),
      },
      {
        name: 'NOTIFICATIONS_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.RMQ,
          options: {
            urls: [
              config.get<string>('micro.rmqUrl') ?? 'amqp://127.0.0.1:5673',
            ],
            queue: config.get<string>('micro.rmqQueue') ?? 'orders-queue',
            queueOptions: { durable: false },
          },
        }),
      },
    ]),
  ],
  exports: [NestClientsModule],
})
export class ClientsModule {}
