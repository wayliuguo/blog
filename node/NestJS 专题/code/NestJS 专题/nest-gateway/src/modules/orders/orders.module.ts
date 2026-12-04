import { Module } from '@nestjs/common';
import { GatewayModule } from '../gateway/gateway.module';
import { OrdersProxyController } from './orders.controller';

@Module({
  imports: [GatewayModule],
  controllers: [OrdersProxyController],
})
export class OrdersModule {}
