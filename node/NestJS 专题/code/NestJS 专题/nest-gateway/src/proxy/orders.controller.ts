import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { ClientGrpc, ClientProxy } from '@nestjs/microservices';
import { Observable, tap } from 'rxjs';
import { toHttp } from '../common/rpc-errors';
import { OrdersGateway } from '../modules/gateway/orders.gateway';
import { CreateOrderDto } from './dto/create-order.dto';

// 对应 inventory.proto 里 service InventoryService 的客户端类型
// 字段一律驼峰：proto-loader 会把 proto 的 snake_case 转成 camelCase
interface InventoryGrpcService {
  getStock(data: { productId: number }): Observable<{
    productId: number;
    name: string;
    stock: number;
  }>;
}

@Controller('orders')
export class OrdersProxyController {
  constructor(
    @Inject('ORDER_CLIENT') private readonly orders: ClientProxy,
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
    private readonly wsGateway: OrdersGateway,
  ) {}

  @Post()
  create(@Body() dto: CreateOrderDto) {
    return toHttp(this.orders.send('orders.create', dto));
  }

  // 写法二演示：与 POST /orders 同一套业务，事务在订单服务里用 QueryRunner 手动接管
  @Post('queryrunner')
  createWithQueryRunner(@Body() dto: CreateOrderDto) {
    return toHttp(this.orders.send('orders.createQueryRunner', dto));
  }

  @Get()
  list() {
    return toHttp(this.orders.send('orders.list', {}));
  }

  @Get('stats')
  stats() {
    return toHttp(this.orders.send('stats.orders', {}));
  }

  // gRPC 演示：网关直接调库存服务（gRPC 只能用 ClientGrpc，不支持 send）
  @Get('inventory/:productId')
  inventory(@Param('productId', ParseIntPipe) productId: number) {
    const svc =
      this.inventoryClient.getService<InventoryGrpcService>('InventoryService');
    return toHttp(svc.getStock({ productId }));
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return toHttp(this.orders.send('orders.findOne', { id }));
  }

  // 订单与状态流水同库两表事务的结果：一次查询看到 created / paid 两条记录
  @Get(':id/logs')
  logs(@Param('id', ParseIntPipe) id: number) {
    return toHttp(this.orders.send('orders.logs', { orderId: id }));
  }

  @Post(':id/pay')
  @HttpCode(200)
  pay(@Param('id', ParseIntPipe) id: number) {
    // WebSocket 连接握在网关手里，支付结果回到网关时由网关自己广播；
    // 订单服务只发 RabbitMQ 事件给通知服务，不关心谁在长连接上
    return toHttp(this.orders.send('orders.pay', { id })).pipe(
      tap((order) => this.wsGateway.broadcastOrderPaid(order as any)),
    );
  }

  @Post(':id/ship')
  @HttpCode(200)
  ship(
    @Param('id', ParseIntPipe) id: number,
    @Query('delayMs') delayMs?: string,
  ) {
    return toHttp(
      this.orders.send('orders.ship', { id, delayMs: Number(delayMs ?? 0) }),
    );
  }
}
