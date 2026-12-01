import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { RedisService } from '../redis/redis.service'
import { ProductsService } from '../products/products.service'

export interface Order {
    id: string
    productId: number
    quantity: number
    total: number
    createdAt: string
}

export interface CreateOrderInput {
    orderId: string
    productId: number
    quantity: number
    holdMs?: number // 仅用于演示锁竞争：让第一个请求多持锁一会儿
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

@Injectable()
export class OrdersService {
    constructor(
        private readonly redis: RedisService,
        private readonly products: ProductsService
    ) {}

    async create(input: CreateOrderInput): Promise<Order> {
        if (!input.orderId || !input.productId || !input.quantity) {
            throw new BadRequestException('orderId / productId / quantity 必填')
        }

        // 幂等：同一个 orderId 已经创建过就直接拒绝，不再走锁
        const existing = await this.redis.get<Order>(`order:${input.orderId}`)
        if (existing) throw new ConflictException('订单已存在（幂等拦截）')

        // 互斥：并发的同一订单只有一个请求能进入业务
        const token = await this.redis.lock(`order:${input.orderId}`, 10)
        if (!token) throw new ConflictException('同一订单正在处理，请勿重复提交')

        try {
            if (input.holdMs) await delay(Number(input.holdMs))
            const product = await this.products.findById(Number(input.productId))
            if (!product) throw new NotFoundException('商品不存在')
            if (product.stock < Number(input.quantity)) throw new ConflictException('库存不足')

            await this.products.update(product.id, { stock: product.stock - Number(input.quantity) })
            // 库存变了，商品缓存也要失效，否则下次 GET 拿到旧库存
            await this.redis.del(`product:${product.id}`)

            const order: Order = {
                id: input.orderId,
                productId: product.id,
                quantity: Number(input.quantity),
                total: product.price * Number(input.quantity),
                createdAt: new Date().toISOString()
            }
            await this.redis.set(`order:${input.orderId}`, order, 300)
            return order
        } finally {
            await this.redis.unlock(`order:${input.orderId}`, token)
        }
    }
}
