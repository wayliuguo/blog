import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';

// 库存写操作的唯一入口：悲观锁事务扣减
// 原来这段逻辑写在订单服务里（读 products → 扣 stock → 写 orders 同一个事务），
// 拆服务后 products 不在订单库，只能由库存服务自己保证原子性，订单服务改成「预占 + 失败补偿」
@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    private readonly dataSource: DataSource,
  ) {}

  async getStock(productId: number) {
    const product = await this.products.findOneBy({ id: productId });
    if (!product) return { productId, name: '', stock: -1 };
    return { productId: product.id, name: product.name, stock: product.stock };
  }

  async reserve(productId: number, quantity: number) {
    return this.dataSource.transaction(async (manager) => {
      const product = await manager
        .getRepository(Product)
        .createQueryBuilder('p')
        .setLock('pessimistic_write')
        .where('p.id = :id', { id: productId })
        .getOne();

      if (!product)
        return {
          ok: false,
          reason: `商品 ${productId} 不存在`,
          httpStatus: 404,
          stock: 0,
          price: '0.00',
          name: '',
        };

      if (product.stock < quantity)
        return {
          ok: false,
          reason: `库存不足：剩余 ${product.stock} 件`,
          httpStatus: 409,
          stock: product.stock,
          price: product.price,
          name: product.name,
        };

      product.stock -= quantity;
      await manager.save(product);
      this.logger.log(
        `库存预占：商品 ${product.name} -${quantity}，剩余 ${product.stock}`,
      );
      return {
        ok: true,
        reason: '',
        httpStatus: 200,
        stock: product.stock,
        price: product.price,
        name: product.name,
      };
    });
  }

  // 补偿：把预占失败或后续流程失败的库存还回去
  async release(productId: number, quantity: number) {
    return this.dataSource.transaction(async (manager) => {
      const product = await manager
        .getRepository(Product)
        .createQueryBuilder('p')
        .setLock('pessimistic_write')
        .where('p.id = :id', { id: productId })
        .getOne();
      if (!product) return { ok: false, stock: 0 };
      product.stock += quantity;
      await manager.save(product);
      this.logger.log(
        `库存释放：商品 ${product.name} +${quantity}，剩余 ${product.stock}`,
      );
      return { ok: true, stock: product.stock };
    });
  }

  lowStock(threshold: number) {
    return this.products.find({
      where: { stock: LessThan(threshold) },
      order: { stock: 'ASC' },
    });
  }
}
