import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'node:path';
import { AppModule } from './app.module';

// 库存服务：纯微服务，没有 HTTP 端口
// NestFactory.create() 之后不调用 listen()，只用 connectMicroservice 挂两个传输器
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('InventoryBootstrap');

  app.enableShutdownHooks();

  // TCP：对网关提供 products 的 CRUD 查询（pattern 形式）
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { port: config.get<number>('micro.tcpPort') ?? 50052 },
  });

  // gRPC：对订单服务提供库存预占 / 释放 / 低库存清单（契约形式）
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'inventory',
      protoPath: join(__dirname, 'modules/inventory/inventory.proto'),
      url: config.get<string>('micro.grpcUrl') ?? '127.0.0.1:50051',
    },
  });

  await app.startAllMicroservices();

  logger.log(
    `nest-inventory-service: TCP :${
      config.get<number>('micro.tcpPort') ?? 50052
    } | gRPC :${
      config.get<string>('micro.grpcUrl') ?? '127.0.0.1:50051'
    } | DB ${config.get<string>('database.database')}`,
  );
}

void bootstrap();
