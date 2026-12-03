import { Controller } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MessagePattern } from '@nestjs/microservices';
import { Order } from '../orders/entities/order.entity';

// TCP 微服务处理端：由 main.ts 里 connectMicroservice(TCP) 挂载，监听 4001
@Controller()
export class StatsController {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
  ) {}

  // 对应 HTTP 层 statsClient.send('stats.orders', {})：请求-响应模式
  @MessagePattern('stats.orders')
  handleStats(): Promise<{ status: number; count: number }[]> {
    return this.ordersRepo
      .createQueryBuilder('o')
      .select('o.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('o.status')
      .getRawMany<{ status: number; count: number }>();
  }
}
