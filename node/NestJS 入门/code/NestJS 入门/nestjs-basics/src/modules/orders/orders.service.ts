import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { UsersService } from '../users/users.service'

export interface OrderItem {
    id: number
    userId: number
    total: number
}

@Injectable()
export class OrdersService {
    private readonly orders: OrderItem[] = []

    constructor(
        private readonly usersService: UsersService, // NestJS 自动注入
        private readonly config: ConfigService // @nestjs/config 暴露的 ConfigService（isGlobal，无需 imports）
    ) {}

    findAll(): OrderItem[] {
        return this.orders
    }

    create(userId: number, total: number): OrderItem {
        const order: OrderItem = { id: Date.now(), userId, total }
        this.orders.push(order)
        return order
    }

    stats(): object {
        return {
            orders: this.orders.length,
            users: this.usersService.findAll().length, // 复用 UsersModule 导出的 UsersService
            port: this.config.get<number>('app.port')
        }
    }
}
