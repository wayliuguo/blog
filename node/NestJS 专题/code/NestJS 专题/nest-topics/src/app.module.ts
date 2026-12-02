import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { CacheDemoModule } from './modules/cache/cache.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ProductsModule } from './modules/products/products.module';
import { QueueModule } from './modules/queue/queue.module';
import { RedisModule } from './modules/redis/redis.module';
import { ScheduleModule } from './modules/schedule/schedule.module';
import { StatsModule } from './modules/stats/stats.module';
import { ThrottleModule } from './modules/throttle/throttle.module';
import { MicroClientsModule } from './micro/micro-clients.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    DatabaseModule,
    MicroClientsModule,
    ScheduleModule,
    ThrottleModule,
    ProductsModule,
    OrdersModule,
    RedisModule,
    CacheDemoModule,
    GatewayModule,
    StatsModule,
    InventoryModule,
    NotificationsModule,
    QueueModule,
    AuthModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
