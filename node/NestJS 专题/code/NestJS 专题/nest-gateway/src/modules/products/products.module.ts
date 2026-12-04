import { Module } from '@nestjs/common';
import { ProductsProxyController } from './products.controller';

@Module({
  controllers: [ProductsProxyController],
})
export class ProductsModule {}
