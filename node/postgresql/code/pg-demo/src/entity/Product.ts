import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm'
import { Order } from './Order'

@Entity('products')
export class Product {
    @PrimaryGeneratedColumn()
    id!: number

    @Column({ name: 'name', type: 'text' })
    name!: string

    @Column({ name: 'category', type: 'text' })
    category!: string

    // PG 的 NUMERIC：TypeORM 返回的是「字符串」而不是 number，避免浮点精度丢失——写代码时要注意
    @Column({ name: 'price', type: 'numeric', precision: 10, scale: 2 })
    price!: string

    @Column({ name: 'stock', type: 'integer', default: 0 })
    stock!: number

    @Column({ name: 'description', type: 'text', default: '' })
    description!: string

    @Column({ name: 'description_en', type: 'text', default: '' })
    descriptionEn!: string

    // PG 的 TEXT[]：array: true 映射数组类型
    @Column({ name: 'tags', type: 'text', array: true, default: () => "'{}'" })
    tags!: string[]

    @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
    createdAt!: Date

    @OneToMany(() => Order, order => order.product)
    orders!: Order[]
}
