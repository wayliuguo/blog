import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { ClientsModule } from './modules/clients/clients.module';
import { DatabaseModule } from './database/database.module';
import { CacheDemoModule } from './modules/cache/cache.module';
import { OrdersModule } from './modules/orders/orders.module';
import { QueueModule } from './modules/queue/queue.module';
import { RedisModule } from './modules/redis/redis.module';
import { ScheduleModule } from './modules/schedule/schedule.module';
import { StatsModule } from './modules/stats/stats.module';

// 订单域：只拥有 orders / order_logs 两张表，商品与库存在 inventory-service
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    DatabaseModule,
    ClientsModule,
    RedisModule,
    OrdersModule,
    CacheDemoModule,
    QueueModule,
    ScheduleModule,
    StatsModule,
  ],
})
export class AppModule {}
