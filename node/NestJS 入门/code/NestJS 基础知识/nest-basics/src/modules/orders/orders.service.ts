import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';

// 基础篇不接数据库：订单同样放内存，重点演示模块间依赖（OrdersModule 依赖 UsersModule 的 exports）
export interface OrderRow {
  id: string;
  userId: string;
  amount: string;
  status: number;
  createdAt: Date;
}

@Injectable()
export class OrdersService {
  private readonly store = new Map<string, OrderRow>();
  private seq = 0;

  constructor(
    private readonly usersService: UsersService,
    private readonly config: ConfigService,
  ) {
    const seeds: Array<Omit<OrderRow, 'id' | 'createdAt'>> = [
      { userId: '1', amount: '99.90', status: 1 },
      { userId: '2', amount: '49.00', status: 1 },
    ];
    for (const seed of seeds) {
      const id = String(++this.seq);
      this.store.set(id, { ...seed, id, createdAt: new Date() });
    }
  }

  findAll(): OrderRow[] {
    return [...this.store.values()]
      .sort((a, b) => Number(a.id) - Number(b.id))
      .slice(0, 20);
  }

  stats() {
    return {
      orders: this.store.size,
      users: this.usersService.count(),
      port: this.config.get<number>('app.port'),
    };
  }

  create(input: { userId: string; amount: number }): OrderRow {
    if (!input.userId || !input.amount) {
      throw new BadRequestException('userId / amount 必填');
    }
    if (!(input.amount > 0)) {
      throw new BadRequestException('amount 必须是正数');
    }
    this.usersService.findOne(input.userId); // 用户不存在会抛 404
    const id = String(++this.seq);
    const row: OrderRow = {
      id,
      userId: input.userId,
      amount: input.amount.toFixed(2),
      status: 1,
      createdAt: new Date(),
    };
    this.store.set(id, row);
    return row;
  }
}
