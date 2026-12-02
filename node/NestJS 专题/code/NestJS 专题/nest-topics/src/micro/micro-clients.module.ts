import { Global, Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'node:path';

// 全局微服务客户端：HTTP 层通过这三个 ClientProxy 调用本进程挂载的传输器（混合应用自调自）
// @Global 后任何模块直接 @Inject('STATS_CLIENT') 使用，不用逐个 import
@Global()
@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'STATS_CLIENT',
        transport: Transport.TCP,
        options: { port: 4001 },
      },
      {
        name: 'INVENTORY_CLIENT',
        transport: Transport.GRPC,
        options: {
          package: 'inventory',
          protoPath: join(__dirname, '../modules/inventory/inventory.proto'),
          url: '127.0.0.1:50051',
        },
      },
      {
        name: 'NOTIFICATIONS_CLIENT',
        transport: Transport.RMQ,
        options: {
          urls: ['amqp://127.0.0.1:5673'],
          queue: 'orders-queue',
          queueOptions: { durable: false },
        },
      },
    ]),
  ],
  exports: [ClientsModule],
})
export class MicroClientsModule {}
