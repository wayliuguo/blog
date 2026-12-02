import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { logger } from '../../common/middlewares/logger.middleware';
import { UsersModule } from '../users/users.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [UsersModule], // stats() 要注入 UsersService，UsersModule 把它 exports 了
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // 函数式中间件只作用于 /orders 路由
    consumer.apply(logger).forRoutes('orders');
  }
}
