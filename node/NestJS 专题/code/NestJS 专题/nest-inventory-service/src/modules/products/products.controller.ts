import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';
import { ProductsService } from './products.service';

// 商品域消息处理端：由 main.ts 里 connectMicroservice(TCP) 挂载，监听 50052
// DTO 校验在网关边界完成，这里收到的是已校验过的纯 JSON
@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @MessagePattern('products.findAll')
  findAll() {
    return this.productsService.findAll();
  }

  @MessagePattern('products.search')
  search(@Payload() data: { keyword: string; page: number; size: number }) {
    return this.productsService.search(data.keyword, data.page, data.size);
  }

  @MessagePattern('products.agg')
  agg() {
    return this.productsService.agg();
  }

  @MessagePattern('products.findOne')
  findOne(@Payload() data: { id: number }) {
    return this.productsService.findOne(data.id);
  }

  @MessagePattern('products.create')
  create(@Payload() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @MessagePattern('products.insert')
  insert(@Payload() dto: CreateProductDto) {
    return this.productsService.insert(dto);
  }

  @MessagePattern('products.update')
  update(@Payload() data: { id: number; dto: UpdateProductDto }) {
    return this.productsService.update(data.id, data.dto);
  }

  @MessagePattern('products.updateDirect')
  updateDirect(@Payload() data: { id: number; dto: UpdateProductDto }) {
    return this.productsService.updateDirect(data.id, data.dto);
  }

  @MessagePattern('products.remove')
  remove(@Payload() data: { id: number }) {
    return this.productsService.remove(data.id);
  }

  @MessagePattern('products.deleteDirect')
  deleteDirect(@Payload() data: { id: number }) {
    return this.productsService.deleteDirect(data.id);
  }
}
