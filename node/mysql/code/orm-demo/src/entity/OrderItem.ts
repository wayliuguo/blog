import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { Order } from './Order'
import { Product } from './Product'

@Entity('order_items', { comment: '订单明细表' })
export class OrderItem {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    @Column({ name: 'order_id', type: 'bigint' })
    orderId!: string

    @Column({ name: 'product_id', type: 'bigint' })
    productId!: string

    @Column({ type: 'int', default: 1 })
    quantity!: number

    /** 下单时的商品单价快照（金额快照不随商品改价变化） */
    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    price!: string

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    @ManyToOne(() => Order)
    @JoinColumn({ name: 'order_id' })
    order?: Order

    @ManyToOne(() => Product)
    @JoinColumn({ name: 'product_id' })
    product?: Product
}
