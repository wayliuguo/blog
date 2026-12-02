import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { logger } from '../../common/middlewares/logger.middleware';
import { Order } from './entities/order.entity';
import { User } from '../users/entities/user.entity';
import { OrderItem } from './entities/order-item.entity';
import { BalanceLog } from './entities/balance-log.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderTransactionService } from './order-transaction.service';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, BalanceLog, User])],
  controllers: [OrdersController],
  providers: [OrdersService, OrderTransactionService],
  exports: [OrdersService],
})
export class OrdersModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(logger).forRoutes('orders');
  }
}
