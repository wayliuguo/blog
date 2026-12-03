import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { ClientGrpc } from '@nestjs/microservices';
import { Observable } from 'rxjs';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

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
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    @Inject('STATS_CLIENT') private readonly statsClient: ClientProxy,
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
  ) {}

  @Post()
  create(@Body() dto: CreateOrderDto) {
    return this.ordersService.create(dto);
  }

  // 写法二演示：与 POST /orders 同一套业务，事务用 QueryRunner 手动接管
  @Post('queryrunner')
  createWithQueryRunner(@Body() dto: CreateOrderDto) {
    return this.ordersService.createWithQueryRunner(dto);
  }

  @Get()
  list() {
    return this.ordersService.list();
  }

  @Get('stats')
  stats() {
    // TCP 微服务演示：HTTP 层把统计查询丢给同进程挂载的 TCP handler
    return this.statsClient.send('stats.orders', {});
  }

  @Get('inventory/:productId')
  inventory(@Param('productId', ParseIntPipe) productId: number) {
    // gRPC 演示：HTTP 层经 gRPC 客户端调用 GetStock（gRPC 只能用 ClientGrpc，不支持 send）
    const svc =
      this.inventoryClient.getService<InventoryGrpcService>('InventoryService');
    return svc.getStock({ productId });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.ordersService.findOne(id);
  }

  @Post(':id/pay')
  @HttpCode(200)
  pay(@Param('id', ParseIntPipe) id: number) {
    return this.ordersService.pay(id);
  }

  @Post(':id/ship')
  @HttpCode(200)
  ship(
    @Param('id', ParseIntPipe) id: number,
    @Query('delayMs') delayMs?: string,
  ) {
    return this.ordersService.ship(id, Number(delayMs ?? 0));
  }
}
