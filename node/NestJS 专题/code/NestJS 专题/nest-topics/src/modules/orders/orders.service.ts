import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { firstValueFrom } from 'rxjs';
import { RedisService } from '../redis/redis.service';
import { QueueService } from '../queue/queue.service';
import { OrdersGateway } from '../gateway/orders.gateway';
import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './entities/order.entity';
import { Product } from '../products/entities/product.entity';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    // 常规读写走 forFeature 注入的 Repository
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    // 事务直接注入 DataSource（TypeOrmCoreModule 自带 @Global，无需自定义令牌）
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
    private readonly queue: QueueService,
    private readonly gateway: OrdersGateway,
    @Inject('NOTIFICATIONS_CLIENT') private readonly rmqClient: ClientProxy,
  ) {}

  // 缓存穿透防护在 get 里体现：读缓存 → 未命中读库 → 回填缓存
  async findOne(id: number): Promise<{ order: Order; cacheHit: boolean }> {
    const cacheKey = `topics:cache:order:${id}`;
    const cached = await this.redis.client.get(cacheKey);
    if (cached) {
      return { order: JSON.parse(cached) as Order, cacheHit: true };
    }
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new NotFoundException(`订单 ${id} 不存在`);
    await this.redis.client.set(cacheKey, JSON.stringify(order), 'EX', 60);
    return { order, cacheHit: false };
  }

  // 下单：Redis 分布式锁防并发超卖 → 事务里检查库存、扣库存、建订单 → 释放锁
  async create(dto: CreateOrderDto) {
    const lockKey = `topics:lock:order:${dto.productId}`;
    const token = `${Date.now()}-${Math.random()}`;

    const locked = await this.redis.client.set(lockKey, token, 'EX', 10, 'NX');
    if (!locked)
      throw new HttpException('当前商品下单人数过多，请稍后再试', 423);

    try {
      return await this.dataSource.transaction(async (manager) => {
        // 悲观锁（SELECT ... FOR UPDATE）：事务内锁行读商品，分布式锁之外的兜底
        const product = await manager.findOne(Product, {
          where: { id: dto.productId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!product)
          throw new NotFoundException(`商品 ${dto.productId} 不存在`);
        if (product.stock < dto.quantity) {
          throw new HttpException(
            `库存不足：剩余 ${product.stock} 件`,
            HttpStatus.CONFLICT,
          );
        }

        product.stock -= dto.quantity;
        await manager.save(product);

        const order = new Order();
        order.userName = dto.userName;
        order.productId = dto.productId;
        order.quantity = dto.quantity;
        order.amount = (Number(product.price) * dto.quantity).toFixed(2);
        await manager.save(order);

        this.logger.log(
          `订单 ${order.id} 创建：${dto.userName} x${dto.quantity} ${product.name} = ¥${order.amount}`,
        );
        return order;
      });
    } finally {
      // Lua 原子释放：只删自己持有的锁
      const releaseScript = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
      await this.redis.client.eval(releaseScript, 1, lockKey, token);
    }
  }

  // 写法二：QueryRunner 手动事务——与 create() 完全同一套业务逻辑，
  // 事务生命周期（connect / startTransaction / commit / rollback / release）全部手动接管
  async createWithQueryRunner(dto: CreateOrderDto) {
    const lockKey = `topics:lock:order:${dto.productId}`;
    const token = `${Date.now()}-${Math.random()}`;

    const locked = await this.redis.client.set(lockKey, token, 'EX', 10, 'NX');
    if (!locked)
      throw new HttpException('当前商品下单人数过多，请稍后再试', 423);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect(); // 从连接池借一条独立连接
    await queryRunner.startTransaction(); // 默认隔离级别，可传 'SERIALIZABLE' 等

    try {
      // 与写法一同一套业务：悲观锁锁行读商品 → 扣库存 → 建订单
      // queryRunner.manager 与回调式的事务 manager 等价，都绑定当前事务
      const product = await queryRunner.manager.findOne(Product, {
        where: { id: dto.productId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!product) {
        throw new NotFoundException(`商品 ${dto.productId} 不存在`);
      }
      if (product.stock < dto.quantity) {
        throw new HttpException(
          `库存不足：剩余 ${product.stock} 件`,
          HttpStatus.CONFLICT,
        );
      }

      product.stock -= dto.quantity;
      await queryRunner.manager.save(product);

      const order = new Order();
      order.userName = dto.userName;
      order.productId = dto.productId;
      order.quantity = dto.quantity;
      order.amount = (Number(product.price) * dto.quantity).toFixed(2);
      await queryRunner.manager.save(order);

      await queryRunner.commitTransaction();
      this.logger.log(
        `[QueryRunner] 订单 ${order.id} 创建：${dto.userName} x${dto.quantity} = ¥${order.amount}`,
      );
      return order;
    } catch (err) {
      await queryRunner.rollbackTransaction(); // 任何一步失败都要手动回滚
      throw err;
    } finally {
      await queryRunner.release(); // 归还连接，无论成败，漏了会泄漏连接
      // Lua 原子释放：只删自己持有的锁
      const releaseScript = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
      await this.redis.client.eval(releaseScript, 1, lockKey, token);
    }
  }

  // 支付：更新状态 → 广播 WS → 发 RMQ 事件（通知中心消费）→ 失效缓存
  async pay(id: number) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new NotFoundException(`订单 ${id} 不存在`);
    if (order.status !== 0)
      throw new HttpException(
        `订单 ${id} 当前状态不可支付`,
        HttpStatus.CONFLICT,
      );

    order.status = 1;
    order.paidAt = new Date();
    await this.ordersRepo.save(order);

    // WebSocket 房间广播：订阅了该订单的客户端实时收到
    this.gateway.broadcastOrderPaid(order);

    // RabbitMQ 事件：解耦的「支付成功」事件，通知中心等下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
      }),
    );

    await this.redis.client.del(`topics:cache:order:${id}`);
    return order;
  }

  // 发货：投递 BullMQ 任务（支持延迟），队列处理器里改状态
  async ship(id: number, delayMs = 0) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new NotFoundException(`订单 ${id} 不存在`);
    if (order.status !== 1)
      throw new HttpException(
        `订单 ${id} 未支付，不能发货`,
        HttpStatus.CONFLICT,
      );
    const job = await this.queue.enqueueShip(id, delayMs);
    return {
      orderId: id,
      jobId: job.id,
      delayMs,
      tip: '由 BullMQ 异步处理，稍后查询订单状态变为 2',
    };
  }

  async closeStaleOrders(): Promise<number> {
    const result = await this.ordersRepo
      .createQueryBuilder()
      .update(Order)
      .set({ status: 3 })
      .where('status = 0 AND created_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE)')
      .execute();
    return result.affected ?? 0;
  }

  async list(): Promise<Order[]> {
    return this.ordersRepo.find({ order: { id: 'DESC' }, take: 20 });
  }
}
