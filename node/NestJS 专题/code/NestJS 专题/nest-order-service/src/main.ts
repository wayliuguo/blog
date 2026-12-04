import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('nest-order-service');

  // 纯微服务：create 之后不调用 listen()，本进程不监听任何 HTTP 端口，只收发消息
  // 参数校验留在网关边界，这里不再挂 ValidationPipe
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.enableShutdownHooks();

  // 不调用 listen() 就必须显式 init()：生命周期钩子（onApplicationBootstrap）在 init 里触发，
  // @nestjs/schedule 的任务注册挂在这个钩子上，漏了它 Cron / Interval / Timeout 一个都不会跑
  await app.init();

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { port: config.get<number>('micro.tcpPort') ?? 4001 },
  });
  await app.startAllMicroservices();

  const port = config.get<number>('micro.tcpPort') ?? 4001;
  logger.log(
    `nest-order-service: TCP :${port} | DB ${config.get<string>(
      'database.database',
    )} | 库存经 gRPC 调 nest-inventory-service | order.paid → RabbitMQ`,
  );
}

void bootstrap();
