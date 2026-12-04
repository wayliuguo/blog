import { Inject, Injectable, Logger } from '@nestjs/common';
import { BizError } from '../../common/biz-error';
import type { ClientGrpc, ClientProxy } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Observable, firstValueFrom } from 'rxjs';
import { RedisService } from '../redis/redis.service';
import { QueueService } from '../queue/queue.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { Order } from './entities/order.entity';
import { OrderLog } from './entities/order-log.entity';

// 库存域契约（对应 modules/clients/inventory.proto，字段一律驼峰）
interface InventoryGrpcService {
  reserveStock(data: { productId: number; quantity: number }): Observable<{
    ok: boolean;
    reason: string;
    httpStatus: number;
    stock: number;
    price: string;
    name: string;
  }>;
  releaseStock(data: {
    productId: number;
    quantity: number;
  }): Observable<{ ok: boolean; stock: number }>;
}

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
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
    @Inject('NOTIFICATIONS_CLIENT') private readonly rmqClient: ClientProxy,
  ) {}

  private get inventory() {
    return this.inventoryClient.getService<InventoryGrpcService>(
      'InventoryService',
    );
  }

  // 缓存穿透防护在 get 里体现：读缓存 → 未命中读库 → 回填缓存
  async findOne(id: number): Promise<{ order: Order; cacheHit: boolean }> {
    const cacheKey = `topics:cache:order:${id}`;
    const cached = await this.redis.client.get(cacheKey);
    if (cached) {
      return { order: JSON.parse(cached) as Order, cacheHit: true };
    }
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new BizError(404, `订单 ${id} 不存在`);
    await this.redis.client.set(cacheKey, JSON.stringify(order), 'EX', 60);
    return { order, cacheHit: false };
  }

  // 下单：Redis 分布式锁防并发 → gRPC 向库存服务预占 → 本地事务写订单 + 流水
  // 跨服务没有数据库事务，失败靠补偿（把预占的库存还回去），这是最小形态的 Saga
  async create(dto: CreateOrderDto) {
    const lockKey = `topics:lock:order:${dto.productId}`;
    const token = `${Date.now()}-${Math.random()}`;

    const locked = await this.redis.client.set(lockKey, token, 'EX', 10, 'NX');
    if (!locked) throw new BizError(423, '当前商品下单人数过多，请稍后再试');

    let reserved = false;
    try {
      const stock = await firstValueFrom(
        this.inventory.reserveStock({
          productId: dto.productId,
          quantity: dto.quantity,
        }),
      );
      // 契约里不抛 gRPC 异常，用 ok/reason/httpStatus 表达失败，网关侧才能还原语义
      if (!stock.ok) throw new BizError(stock.httpStatus || 409, stock.reason);
      reserved = true;

      return await this.dataSource.transaction(async (manager) => {
        const order = new Order();
        order.userName = dto.userName;
        order.productId = dto.productId;
        order.quantity = dto.quantity;
        order.amount = (Number(stock.price) * dto.quantity).toFixed(2);
        await manager.save(order);

        // 同库两表事务：订单与状态流水要么都落库，要么都回滚
        const log = new OrderLog();
        log.orderId = order.id;
        log.action = 'created';
        log.detail = `${dto.userName} x${dto.quantity} ${stock.name}`;
        await manager.save(log);

        this.logger.log(
          `订单 ${order.id} 创建：${dto.userName} x${dto.quantity} ${stock.name} = ¥${order.amount}`,
        );
        return order;
      });
    } catch (err) {
      if (reserved) {
        // 补偿：本地事务失败就把预占的库存还回去，否则库存被永久占用
        await firstValueFrom(
          this.inventory.releaseStock({
            productId: dto.productId,
            quantity: dto.quantity,
          }),
        ).catch(() => {
          this.logger.error(`订单 ${dto.productId} 库存补偿失败，需要人工介入`);
        });
      }
      throw err;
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
    if (!locked) throw new BizError(423, '当前商品下单人数过多，请稍后再试');

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect(); // 从连接池借一条独立连接
    await queryRunner.startTransaction(); // 默认隔离级别，可传 'SERIALIZABLE' 等

    let reserved = false;
    try {
      const stock = await firstValueFrom(
        this.inventory.reserveStock({
          productId: dto.productId,
          quantity: dto.quantity,
        }),
      );
      if (!stock.ok) throw new BizError(stock.httpStatus || 409, stock.reason);
      reserved = true;

      const order = new Order();
      order.userName = dto.userName;
      order.productId = dto.productId;
      order.quantity = dto.quantity;
      order.amount = (Number(stock.price) * dto.quantity).toFixed(2);
      await queryRunner.manager.save(order);

      const log = new OrderLog();
      log.orderId = order.id;
      log.action = 'created';
      log.detail = `[QueryRunner] ${dto.userName} x${dto.quantity} ${stock.name}`;
      await queryRunner.manager.save(log);

      await queryRunner.commitTransaction();
      this.logger.log(
        `[QueryRunner] 订单 ${order.id} 创建：${dto.userName} x${dto.quantity} = ¥${order.amount}`,
      );
      return order;
    } catch (err) {
      await queryRunner.rollbackTransaction(); // 任何一步失败都要手动回滚
      if (reserved) {
        await firstValueFrom(
          this.inventory.releaseStock({
            productId: dto.productId,
            quantity: dto.quantity,
          }),
        ).catch(() => undefined);
      }
      throw err;
    } finally {
      await queryRunner.release(); // 归还连接，无论成败，漏了会泄漏连接
      const releaseScript = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
      await this.redis.client.eval(releaseScript, 1, lockKey, token);
    }
  }

  // 支付：事务里改状态 + 写流水 → 发 RabbitMQ 事件给通知服务 → 失效缓存
  // WebSocket 广播不在这里：长连接握在网关手里，支付结果回到网关时由网关自己推
  async pay(id: number) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new BizError(404, `订单 ${id} 不存在`);
    if (order.status !== 0)
      throw new BizError(409, `订单 ${id} 当前状态不可支付`);

    order.status = 1;
    order.paidAt = new Date();

    await this.dataSource.transaction(async (manager) => {
      await manager.save(order);
      const log = new OrderLog();
      log.orderId = order.id;
      log.action = 'paid';
      log.detail = `金额 ¥${order.amount}`;
      await manager.save(log);
    });

    // RabbitMQ 事件：解耦的「支付成功」事件，下游自己消费
    await firstValueFrom(
      this.rmqClient.emit('order.paid', {
        orderId: order.id,
        userName: order.userName,
        amount: order.amount,
        paidAt: order.paidAt,
      }),
    );

    await this.redis.client.del(`topics:cache:order:${id}`);
    return order;
  }

  // 发货：投递 BullMQ 任务（支持延迟），队列处理器里改状态
  async ship(id: number, delayMs = 0) {
    const order = await this.ordersRepo.findOneBy({ id });
    if (!order) throw new BizError(404, `订单 ${id} 不存在`);
    if (order.status !== 1)
      throw new BizError(409, `订单 ${id} 未支付，不能发货`);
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

  async logs(orderId: number): Promise<OrderLog[]> {
    return this.dataSource
      .getRepository(OrderLog)
      .find({ where: { orderId }, order: { id: 'ASC' } });
  }
}
