import { Module } from '@nestjs/common';
import { GatewayModule } from '../modules/gateway/gateway.module';
import { CacheProxyController } from './cache.controller';
import { OrdersProxyController } from './orders.controller';
import { ProductsProxyController } from './products.controller';
import { ScheduleProxyController } from './schedule.controller';

// 转发层：HTTP 路由 → 微服务 pattern，一个控制器对应一个下游服务域
// 下游客户端由全局的 MicroClientsModule 提供；WebSocket 网关要显式 import
@Module({
  imports: [GatewayModule],
  controllers: [
    OrdersProxyController,
    ProductsProxyController,
    CacheProxyController,
    ScheduleProxyController,
  ],
})
export class ProxyModule {}
