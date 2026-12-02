import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BalanceLog } from './entities/balance-log.entity';
import { Order } from './entities/order.entity';
import { User } from '../users/entities/user.entity';

// 下单事务：扣余额 + 建订单 + 写流水，三步同生共死
@Injectable()
export class OrderTransactionService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async create(userId: string, amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('amount 必须是正数');
    }

    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, { where: { id: userId } });
      if (!user) throw new NotFoundException(`用户 ${userId} 不存在`);

      const balance = Number(user.balance);
      if (balance < amount) {
        throw new BadRequestException(
          `余额不足：当前 ${balance.toFixed(2)}，需 ${amount.toFixed(2)}`,
        );
      }

      const remaining = (balance - amount).toFixed(2);
      await manager.update(User, { id: userId }, { balance: remaining });

      const orderResult = await manager.insert(Order, {
        userId,
        amount: amount.toFixed(2),
        status: 1,
      });
      const logResult = await manager.insert(BalanceLog, {
        userId,
        changeAmount: (-amount).toFixed(2),
        type: 'pay',
      });

      return {
        orderId: String(orderResult.identifiers[0].id),
        remainingBalance: remaining,
        balanceLogId: String(logResult.identifiers[0].id),
      };
    });
  }
}
