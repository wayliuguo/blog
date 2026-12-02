import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from './entities/product.entity';

// 商品实体归属 products 模块；目前只做实体声明，接口后续扩展
@Module({
  imports: [TypeOrmModule.forFeature([Product])],
})
export class ProductsModule {}
