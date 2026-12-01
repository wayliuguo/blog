import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { RedisModule } from './redis/redis.module'
import { ProductsModule } from './products/products.module'
import { OrdersModule } from './orders/orders.module'
import { AppController } from './app.controller'
import { RateLimitGuard } from './common/rate-limit.guard'

@Module({
    imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
        RedisModule.forRoot(),
        ProductsModule,
        OrdersModule
    ],
    controllers: [AppController],
    providers: [RateLimitGuard]
})
export class AppModule {}
