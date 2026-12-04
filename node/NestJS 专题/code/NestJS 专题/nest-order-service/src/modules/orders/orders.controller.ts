import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

// 订单域消息处理端：由 main.ts 里 connectMicroservice(TCP) 挂载，监听 4001
// pattern 与网关的 HTTP 路由一一对应，网关只做协议转换，不含业务逻辑
@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @MessagePattern('orders.create')
  create(@Payload() dto: CreateOrderDto) {
    return this.ordersService.create(dto);
  }

  // 写法二演示：与 orders.create 同一套业务，事务用 QueryRunner 手动接管
  @MessagePattern('orders.createQueryRunner')
  createWithQueryRunner(@Payload() dto: CreateOrderDto) {
    return this.ordersService.createWithQueryRunner(dto);
  }

  @MessagePattern('orders.list')
  list() {
    return this.ordersService.list();
  }

  @MessagePattern('orders.findOne')
  findOne(@Payload() data: { id: number }) {
    return this.ordersService.findOne(data.id);
  }

  @MessagePattern('orders.pay')
  pay(@Payload() data: { id: number }) {
    return this.ordersService.pay(data.id);
  }

  @MessagePattern('orders.ship')
  ship(@Payload() data: { id: number; delayMs: number }) {
    return this.ordersService.ship(data.id, data.delayMs);
  }

  @MessagePattern('orders.logs')
  logs(@Payload() data: { orderId: number }) {
    return this.ordersService.logs(data.orderId);
  }
}
