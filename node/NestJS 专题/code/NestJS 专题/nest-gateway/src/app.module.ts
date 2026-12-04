import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import configuration from './config/configuration';
import { MicroClientsModule } from './micro/micro-clients.module';
import { AuthModule } from './modules/auth/auth.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { KafkaModule } from './modules/kafka/kafka.module';
import { RedisModule } from './modules/redis/redis.module';
import { ThrottleModule } from './modules/throttle/throttle.module';
import { ProxyModule } from './proxy/proxy.module';

// 网关自身只有几类本地模块：鉴权、限流、Redis / WebSocket 连接管理、Kafka 对照实验
// 业务模块（orders / products / cache / schedule / stats）都在下游服务进程里
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    MicroClientsModule,
    ThrottleModule,
    RedisModule,
    GatewayModule,
    KafkaModule,
    AuthModule,
    ProxyModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
