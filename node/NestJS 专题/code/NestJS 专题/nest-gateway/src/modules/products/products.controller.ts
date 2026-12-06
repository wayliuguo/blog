import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { toHttp } from '../../common/rpc-errors';
import { CreateProductDto, UpdateProductDto } from './dto/create-product.dto';

// 商品域全部转发到 nest-inventory-service（TCP 50052）
// 路由路径与拆分前完全一致：对外契约不变，是网关做协议转换的意义
@Controller('products')
export class ProductsProxyController {
  constructor(
    @Inject('PRODUCT_CLIENT') private readonly products: ClientProxy,
  ) {}

  @Get()
  findAll() {
    return toHttp(this.products.send('products.findAll', {}));
  }

  // 静态路由必须排在 :id 之前，否则会被动态参数吃掉
  @Get('search')
  search(
    @Query('keyword') keyword = '',
    @Query('page') page = '1',
    @Query('size') size = '5',
  ) {
    return toHttp(
      this.products.send('products.search', {
        keyword,
        page: Number(page),
        size: Number(size),
      }),
    );
  }

  @Get('agg')
  agg() {
    return toHttp(this.products.send('products.agg', {}));
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return toHttp(this.products.send('products.findOne', { id }));
  }

  // 对比接口：insert 直发 INSERT，与 @Post() 的 save 走不同 message pattern
  @Post('insert')
  insert(@Body() dto: CreateProductDto) {
    return toHttp(this.products.send('products.insert', dto));
  }

  @Post()
  create(@Body() dto: CreateProductDto) {
    return toHttp(this.products.send('products.create', dto));
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return toHttp(this.products.send('products.update', { id, dto }));
  }

  // 对比接口：PUT 直发 UPDATE，PATCH 走 preload + save
  @Put(':id')
  updateDirect(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return toHttp(this.products.send('products.updateDirect', { id, dto }));
  }

  // 对比接口：直发 DELETE；静态段写在 :id 前，避免被动态路由吃掉
  @Delete(':id/direct')
  deleteDirect(@Param('id', ParseIntPipe) id: number) {
    return toHttp(this.products.send('products.deleteDirect', { id }));
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return toHttp(this.products.send('products.remove', { id }));
  }
}
