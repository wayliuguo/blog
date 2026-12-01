import { Injectable } from '@nestjs/common'

export interface Product {
    id: number
    name: string
    price: number
    stock: number
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

@Injectable()
export class ProductsService {
    // 用内存 Map 当「数据库」替身，让例子只聚焦 Redis，不引入 MySQL 噪音
    private readonly db = new Map<number, Product>([
        [1, { id: 1, name: '无线蓝牙耳机', price: 199, stock: 20 }],
        [2, { id: 2, name: '机械键盘', price: 399, stock: 10 }],
        [3, { id: 3, name: '4K 显示器', price: 1299, stock: 5 }]
    ])

    // 模拟数据库查询耗时，方便观察 Cache Aside 命中前后的差异
    async findById(id: number): Promise<Product | null> {
        await delay(80)
        return this.db.get(id) || null
    }

    async update(id: number, patch: Partial<Product>): Promise<Product | null> {
        const current = this.db.get(id)
        if (!current) return null
        await delay(20)
        const next = { ...current, ...patch }
        this.db.set(id, next)
        return next
    }
}
