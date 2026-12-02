import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';

// gRPC 服务端：由 main.ts 里 connectMicroservice(GRPC) 挂载，监听 50051
// 方法名对应 inventory.proto 里的 rpc GetStock
@Controller()
export class InventoryController {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  @GrpcMethod('InventoryService', 'GetStock')
  async getStock(data: { product_id: number }): Promise<{
    product_id: number;
    name: string;
    stock: number;
  }> {
    const product = await this.products.findOneBy({ id: data.product_id });
    if (!product) throw new NotFoundException(`商品 ${data.product_id} 不存在`);
    return { product_id: product.id, name: product.name, stock: product.stock };
  }
}
