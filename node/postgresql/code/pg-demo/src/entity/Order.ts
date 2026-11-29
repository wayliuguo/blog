import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm'
import { User } from './User'
import { Product } from './Product'

@Entity('orders')
export class Order {
    @PrimaryGeneratedColumn()
    id!: number

    // 标准模式：显式 @Column 存外键值 + 同名 @JoinColumn 告诉 TypeORM 外键列位置
    @Column({ name: 'user_id', type: 'integer' })
    userId!: number

    @ManyToOne(() => User, user => user.orders)
    @JoinColumn({ name: 'user_id' })
    user!: User

    @Column({ name: 'product_id', type: 'integer' })
    productId!: number

    @ManyToOne(() => Product, product => product.orders)
    @JoinColumn({ name: 'product_id' })
    product!: Product

    @Column({ name: 'qty', type: 'integer' })
    qty!: number

    @Column({ name: 'amount', type: 'numeric', precision: 10, scale: 2 })
    amount!: string

    @Column({ name: 'status', type: 'text', default: 'paid' })
    status!: string

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date
}
