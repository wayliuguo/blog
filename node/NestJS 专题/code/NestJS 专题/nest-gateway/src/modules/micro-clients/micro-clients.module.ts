import { Global, Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { join } from 'node:path';

// 网关的下游客户端清单：TCP 连两个业务服务，gRPC 连库存服务
// registerAsync 的每个条目单独给 useFactory/inject，地址全部来自 ConfigService
// @Global 后任何模块直接 @Inject('ORDER_CLIENT') 使用，不用逐个 import
@Global()
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'ORDER_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: { port: config.get<number>('micro.orderTcpPort') ?? 4001 },
        }),
      },
      {
        name: 'PRODUCT_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            port: config.get<number>('micro.productTcpPort') ?? 50052,
          },
        }),
      },
      {
        name: 'INVENTORY_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            package: 'inventory',
            // 契约文件在服务端与各客户端各存一份：真实工程用独立 proto 仓库或代码生成统一分发
            protoPath: join(__dirname, '../../clients/inventory.proto'),
            url:
              config.get<string>('micro.inventoryGrpcUrl') ?? '127.0.0.1:50051',
          },
        }),
      },
    ]),
  ],
  exports: [ClientsModule],
})
export class MicroClientsModule {}
