// @nestjs/core 必须最先 import：否则 @nestjs/microservices 先加载 socket-module
// 会触发循环依赖，WebSocket 网关无法挂载到 HTTP 端口
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

// 网关是唯一对外的 HTTP 入口：业务全部下沉到 order-service / inventory-service
// 这里只做协议转换、鉴权、限流、参数校验与 WebSocket 推送，自己不连数据库
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // 安全加固：helmet 默认头 + 手动 CORS
  app.use(helmet());
  app.enableCors({ origin: true, credentials: true });

  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  // DTO 校验留在网关边界：非法请求不进入内网，下游服务只收已校验的数据
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = config.get<number>('app.port') ?? 3001;
  await app.listen(port);
  console.log(
    `nest-gateway: HTTP/WS http://localhost:${port} → orders tcp:${config.get(
      'micro.orderTcpPort',
    )} | products tcp:${config.get(
      'micro.productTcpPort',
    )} | inventory grpc:${config.get('micro.inventoryGrpcUrl')}`,
  );
}

void bootstrap();
