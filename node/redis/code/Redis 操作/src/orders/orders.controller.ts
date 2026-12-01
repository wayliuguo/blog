import { Body, Controller, Post } from '@nestjs/common'
import { CreateOrderInput, Order, OrdersService } from './orders.service'

@Controller('orders')
export class OrdersController {
    constructor(private readonly orders: OrdersService) {}

    @Post()
    create(@Body() body: CreateOrderInput): Promise<Order> {
        return this.orders.create(body)
    }
}
