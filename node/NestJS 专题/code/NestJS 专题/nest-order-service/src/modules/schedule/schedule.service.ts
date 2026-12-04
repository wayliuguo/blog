import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, Interval, Timeout } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { ClientGrpc } from '@nestjs/microservices';
import { Observable, firstValueFrom } from 'rxjs';
import { Order } from '../orders/entities/order.entity';

interface InventoryGrpcService {
  listLowStock(data: { threshold: number }): Observable<{
    items: { productId: number; name: string; stock: number }[];
  }>;
}

// 定时任务三件套：Cron（订单超时关闭）、Interval（低库存巡检）、Timeout（启动后一次性预热）
// 低库存巡检的数据不在本服务，必须经 gRPC 向库存服务要——定时任务同样受服务边界约束
@Injectable()
export class ScheduleService {
  private readonly logger = new Logger(ScheduleService.name);
  lastRuns: Record<string, string> = {};

  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
  ) {}

  // 每 30 秒：把创建超过 10 分钟仍未支付的订单置为已关闭（status 3）
  @Cron('*/30 * * * * *', { name: 'close-stale-orders' })
  async closeStaleOrders() {
    const result = await this.ordersRepo
      .createQueryBuilder()
      .update(Order)
      .set({ status: 3 })
      .where('status = 0 AND created_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE)')
      .execute();
    const affected = result.affected ?? 0;
    if (affected > 0)
      this.logger.log(`定时任务：关闭了 ${affected} 笔超时未支付订单`);
    this.lastRuns['close-stale-orders'] = new Date().toISOString();
  }

  // 每 60 秒：低库存巡检（跨服务查询库存域）
  @Interval(60_000)
  async lowStockCheck() {
    const svc =
      this.inventoryClient.getService<InventoryGrpcService>('InventoryService');
    const res = await firstValueFrom(svc.listLowStock({ threshold: 20 }));
    if (res.items.length > 0)
      this.logger.warn(
        `低库存商品：${res.items
          .map((r) => `${r.name}(${r.stock})`)
          .join(', ')}`,
      );
    this.lastRuns['low-stock-check'] = new Date().toISOString();
  }

  // 应用启动 5 秒后执行一次：预热订单计数等
  @Timeout(5_000)
  async warmUp() {
    await this.ordersRepo.count();
    this.logger.log('启动预热完成（Timeout 任务）');
    this.lastRuns['warm-up'] = new Date().toISOString();
  }
}
