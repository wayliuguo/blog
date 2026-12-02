import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order } from './entities/order.entity';
import { User } from '../users/entities/user.entity';
import { RedisService } from '../../shared/redis/redis.service';
import { OrderTransactionService } from './order-transaction.service';

export interface OrderView {
  id: string;
  userId: string;
  total: string;
  status: number;
  createdAt: Date;
}

function toView(order: Order): OrderView {
  return {
    id: order.id,
    userId: order.userId,
    total: order.amount,
    status: order.status,
    createdAt: order.createdAt,
  };
}

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly orderTransaction: OrderTransactionService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  async findAll(): Promise<OrderView[]> {
    const rows = await this.orders.find({ order: { id: 'ASC' }, take: 20 });
    return rows.map(toView);
  }

  async stats() {
    const [orderCount, userCount] = await Promise.all([
      this.orders.count(),
      this.users.count(),
    ]);
    return {
      orders: orderCount,
      users: userCount,
      port: this.config.get<number>('app.port'),
    };
  }

  // 幂等键 + Redis 锁 + 数据库事务，三者组合才是可重复提交的下单接口
  async create(input: { orderId: string; userId: string; amount: number }) {
    if (!input.orderId || !input.userId || !input.amount) {
      throw new BadRequestException('orderId / userId / amount 必填');
    }

    const existing = await this.redis.get(`order:${input.orderId}`);
    if (existing) throw new ConflictException('订单已存在（幂等拦截）');

    const token = await this.redis.lock(`order:${input.orderId}`, 10);
    if (!token) throw new ConflictException('同一订单正在处理，请勿重复提交');

    try {
      const result = await this.orderTransaction.create(
        input.userId,
        Number(input.amount),
      );
      await this.redis.set(`order:${input.orderId}`, result, 300);
      await this.redis.delByPrefix('user:list:');
      await this.redis.del(`user:${input.userId}`);
      return { idempotencyKey: input.orderId, ...result };
    } finally {
      await this.redis.unlock(`order:${input.orderId}`, token);
    }
  }
}
