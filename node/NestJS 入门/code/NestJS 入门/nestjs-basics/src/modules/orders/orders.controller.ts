import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  async findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return { page, orders: await this.ordersService.findAll() };
  }

  @Get('stats')
  stats() {
    return this.ordersService.stats();
  }

  @Get('errors/:type')
  throwOne(@Param('type') type: string): never {
    switch (type) {
      case 'bad-request':
        throw new BadRequestException('参数错误');
      case 'unauthorized':
        throw new UnauthorizedException('未登录');
      case 'forbidden':
        throw new ForbiddenException('无权限');
      case 'not-found':
        throw new NotFoundException('资源不存在');
      case 'conflict':
        throw new ConflictException('资源冲突');
      default:
        throw new InternalServerErrorException('服务器错误');
    }
  }

  @Post()
  create(@Body() body: { orderId: string; userId: string; amount: number }) {
    return this.ordersService.create(body);
  }
}
