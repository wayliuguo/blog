import { Body, Controller, Get, NotFoundException, Param, Patch } from '@nestjs/common'
import { RedisService } from '../redis/redis.service'
import { Product, ProductsService } from './products.service'

@Controller('products')
export class ProductsController {
    constructor(
        private readonly redis: RedisService,
        private readonly products: ProductsService
    ) {}

    @Get(':id')
    async get(@Param('id') id: string) {
        const result = await this.redis.getOrLoad<Product>(`product:${id}`, 60, () =>
            this.products.findById(Number(id))
        )
        return {
            cache: result.hit ? 'hit' : 'miss',
            data: result.data
        }
    }

    @Patch(':id')
    async patch(@Param('id') id: string, @Body() body: Record<string, unknown>) {
        // 白名单：不让请求体直接覆盖 Service 内部字段
        const patch: Partial<Product> = {}
        if (typeof body.name === 'string') patch.name = body.name
        if (typeof body.price === 'number') patch.price = body.price
        if (typeof body.stock === 'number') patch.stock = body.stock

        const updated = await this.products.update(Number(id), patch)
        if (!updated) throw new NotFoundException('商品不存在')

        // 写路径：先写库，再删缓存；下次 GET 会以库里的新值重建缓存
        await this.redis.del(`product:${id}`)
        return { message: '已写库并删除缓存', data: updated }
    }
}
