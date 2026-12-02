import { Inject, Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';

// 发货队列的生产者：HTTP 层调用 enqueueShip，处理器异步消费
@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(@Inject('SHIP_QUEUE') private readonly shipQueue: Queue) {}

  enqueueShip(orderId: number, delayMs = 0) {
    this.logger.log(`订单 ${orderId} 发货任务入队（延迟 ${delayMs}ms）`);
    return this.shipQueue.add(
      'ship',
      { orderId },
      { delay: delayMs, attempts: 3, backoff: { type: 'fixed', delay: 2000 } },
    );
  }
}
