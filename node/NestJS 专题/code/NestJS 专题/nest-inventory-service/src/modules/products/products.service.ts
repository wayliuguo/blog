import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BizError } from '../../common/biz-error';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';
import { Product } from './entities/product.entity';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
  ) {}

  // 查全量：find 支持排序、筛选等条件对象
  findAll(): Promise<Product[]> {
    return this.productsRepository.find({ order: { id: 'ASC' } });
  }

  // 查单个：findOneBy 按等值条件查一行，查不到返回 null
  async findOne(id: number): Promise<Product> {
    const product = await this.productsRepository.findOneBy({ id });
    if (!product) throw new BizError(404, `商品 ${id} 不存在`);
    return product;
  }

  // QueryBuilder：LIKE 筛选 + skip/take 分页，getManyAndCount 一次拿数据和总数
  async search(keyword: string, page = 1, size = 5) {
    const [items, total] = await this.productsRepository
      .createQueryBuilder('p')
      .where('p.name LIKE :keyword', { keyword: `%${keyword}%` })
      .orderBy('p.id', 'ASC')
      .skip((page - 1) * size)
      .take(size)
      .getManyAndCount();
    return { items, total, page, size };
  }

  // QueryBuilder 聚合：SUM/AVG/COUNT 一条 SQL 汇总，结果走 getRawOne（键名用别名）
  agg(): Promise<
    | {
        productCount: string;
        totalStock: string;
        avgPrice: string;
      }
    | undefined
  > {
    return this.productsRepository
      .createQueryBuilder('p')
      .select('COUNT(*)', 'productCount')
      .addSelect('SUM(p.stock)', 'totalStock')
      .addSelect('AVG(p.price)', 'avgPrice')
      .getRawOne();
  }

  // 增：save 对「无主键」的实体执行 INSERT，同时还能接住关系级联
  async create(dto: CreateProductDto): Promise<Product> {
    const product = new Product();
    product.name = dto.name;
    product.price = dto.price.toFixed(2); // decimal 列收字符串，两位小数补齐
    product.stock = dto.stock;
    return this.productsRepository.save(product);
  }

  // 增（对比）：insert 只发一条 INSERT，不加载实体、不触发钩子、不处理级联
  async insert(dto: CreateProductDto) {
    const result = await this.productsRepository.insert({
      name: dto.name,
      price: dto.price.toFixed(2),
      stock: dto.stock,
    });
    return { id: result.identifiers[0].id };
  }

  // 改：preload 一步完成「按 id 查旧实体 + 合并新值」，查不到返回 undefined
  // 比 findOne 再手动赋值少一次往返；合并后仍要 save 才落库
  async update(id: number, dto: UpdateProductDto): Promise<Product> {
    const merged = await this.productsRepository.preload({
      id,
      name: dto.name,
      price: dto.price === undefined ? undefined : dto.price.toFixed(2),
      stock: dto.stock,
    });
    if (!merged) throw new BizError(404, `商品 ${id} 不存在`);
    return this.productsRepository.save(merged);
  }

  // 改（对比）：update 只发一条 UPDATE，不查旧实体、不触发钩子
  async updateDirect(id: number, dto: UpdateProductDto) {
    const patch: Partial<Product> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.price !== undefined) patch.price = dto.price.toFixed(2);
    if (dto.stock !== undefined) patch.stock = dto.stock;
    if (Object.keys(patch).length === 0) {
      throw new BizError(400, '至少提供一个待更新字段');
    }
    const result = await this.productsRepository.update(id, patch);
    if (!result.affected) throw new BizError(404, `商品 ${id} 不存在`);
    return { affected: result.affected };
  }

  // 删：remove 接收「实体对象」，删除前会触发实体生命周期钩子；
  // 另有 delete(id) 只发一条 DELETE SQL、不加载实体、不触发钩子——按需取舍
  async remove(id: number): Promise<Product> {
    const product = await this.findOne(id); // 先查，查不到直接 404
    return this.productsRepository.remove(product);
  }

  // 删（对比）：delete 只发一条 DELETE，不加载实体、不触发钩子
  async deleteDirect(id: number) {
    const result = await this.productsRepository.delete(id);
    if (!result.affected) throw new BizError(404, `商品 ${id} 不存在`);
    return { affected: result.affected };
  }
}
