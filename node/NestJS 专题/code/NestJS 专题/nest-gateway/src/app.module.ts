import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import configuration from './config/configuration';
import { CacheModule } from './modules/cache/cache.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ProductsModule } from './modules/products/products.module';
import { ScheduleModule } from './modules/schedule/schedule.module';
import { MicroClientsModule } from './modules/micro-clients/micro-clients.module';
import { AuthModule } from './modules/auth/auth.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { KafkaModule } from './modules/kafka/kafka.module';
import { RedisModule } from './modules/redis/redis.module';
import { ThrottleModule } from './modules/throttle/throttle.module';

// 网关自身只做协议转换与横切关注点：鉴权、限流、Redis / WebSocket 连接管理、Kafka 对照实验
// 每个 HTTP 转发控制器按业务域独立成模块，下游业务仍留在 order-service / inventory-service
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    MicroClientsModule,
    ThrottleModule,
    RedisModule,
    GatewayModule,
    KafkaModule,
    AuthModule,
    OrdersModule,
    ProductsModule,
    CacheModule,
    ScheduleModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
