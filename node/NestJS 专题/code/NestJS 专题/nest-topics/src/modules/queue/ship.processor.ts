import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity';

// 发货队列的消费者：任务到来时把订单状态 1（已支付）→ 2（已发货）
@Processor('order-ship')
export class ShipProcessor extends WorkerHost {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
  ) {
    super();
  }

  async process(job: Job<{ orderId: number }>) {
    const orderId = job.data.orderId;
    console.log(
      `[queue] 开始处理发货任务 ${job.id}：订单 ${orderId}（尝试第 ${
        job.attemptsMade + 1
      } 次）`,
    );
    const order = await this.ordersRepo.findOneBy({ id: orderId });
    if (!order) throw new Error(`订单 ${orderId} 不存在`);
    if (order.status !== 1) {
      throw new Error(
        `订单 ${orderId} 状态为 ${order.status}，只有已支付订单能发货`,
      );
    }
    order.status = 2;
    await this.ordersRepo.save(order);
    return { orderId, shippedAt: new Date().toISOString() };
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<{ orderId: number }>) {
    console.log(
      `[queue] 发货任务 ${job.id} 完成：订单 ${job.data.orderId} 已发货`,
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error) {
    console.log(
      `[queue] 发货任务 ${job.id} 失败（第 ${job.attemptsMade} 次）：${err.message}`,
    );
  }
}
