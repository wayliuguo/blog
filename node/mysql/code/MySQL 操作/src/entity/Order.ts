import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm'
import { User } from './User'
import { OrderItem } from './OrderItem'

@Entity('orders', { comment: '订单表' })
export class Order {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    /** 下单用户（逻辑关联，schema 未声明物理外键） */
    @Column({ name: 'user_id', type: 'bigint' })
    userId!: string

    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    amount!: string

    @Column({ type: 'tinyint', default: 1 })
    status!: number

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    /** N:1 —— 多的一方存对方主键，JoinColumn 指向 user_id 列 */
    @ManyToOne(() => User, user => user.orders)
    @JoinColumn({ name: 'user_id' })
    user?: User

    /** 1:N 反向关系，不落库，只做关联加载 */
    @OneToMany(() => OrderItem, item => item.order)
    items?: OrderItem[]
}
