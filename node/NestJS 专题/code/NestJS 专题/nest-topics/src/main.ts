// @nestjs/core 必须最先 import：否则 @nestjs/microservices 先加载 socket-module
// 会触发循环依赖，WebSocket 网关无法挂载到 HTTP 端口
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import helmet from 'helmet';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // 安全加固：helmet 默认头 + 手动 CORS
  app.use(helmet());
  app.enableCors({ origin: true, credentials: true });

  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // 混合应用（hybrid app）：HTTP 之外再挂三种微服务传输器，同一个进程全演示
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { port: config.get<number>('micro.tcpPort') ?? 4001 },
  });
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'inventory',
      protoPath: join(__dirname, 'modules/inventory/inventory.proto'),
      url: '127.0.0.1:50051',
    },
  });
  app.connectMicroservice({
    transport: Transport.RMQ,
    options: {
      urls: [config.get<string>('micro.rmqUrl') ?? 'amqp://127.0.0.1:5673'],
      queue: config.get<string>('micro.rmqQueue') ?? 'orders-queue',
      queueOptions: { durable: false },
      noAck: false,
    },
  });
  await app.startAllMicroservices();

  const port = config.get<number>('app.port') ?? 3001;
  await app.listen(port);
  console.log(
    `nest-topics: HTTP http://localhost:${port} | TCP :4001 | gRPC :50051 | RMQ ${config.get<string>(
      'micro.rmqUrl',
    )}`,
  );
}

void bootstrap();
