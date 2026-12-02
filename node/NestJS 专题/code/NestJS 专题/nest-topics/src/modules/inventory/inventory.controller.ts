import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';

// gRPC 服务端：由 main.ts 里 connectMicroservice(GRPC) 挂载，监听 50051
// 方法名对应 inventory.proto 里的 rpc GetStock
// 坑：proto-loader 默认把字段名转成驼峰——proto 里写 snake_case，
// TS 侧收发的字段一律是 camelCase（productId），照抄 proto 的 product_id 拿到 undefined
@Controller()
export class InventoryController {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  @GrpcMethod('InventoryService', 'GetStock')
  async getStock(data: { productId: number }): Promise<{
    productId: number;
    name: string;
    stock: number;
  }> {
    const product = await this.products.findOneBy({ id: data.productId });
    if (!product) throw new NotFoundException(`商品 ${data.productId} 不存在`);
    return { productId: product.id, name: product.name, stock: product.stock };
  }
}
