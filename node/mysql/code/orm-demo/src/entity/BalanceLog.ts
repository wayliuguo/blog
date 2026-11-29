import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { User } from './User'

@Entity('balance_log', { comment: '余额流水表' })
export class BalanceLog {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    @Column({ name: 'user_id', type: 'bigint' })
    userId!: string

    /** 正=充值 负=消费 */
    @Column({ name: 'change_amount', type: 'decimal', precision: 10, scale: 2 })
    changeAmount!: string

    /** pay=消费 recharge=充值 */
    @Column({ type: 'varchar', length: 16 })
    type!: string

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    @ManyToOne(() => User)
    @JoinColumn({ name: 'user_id' })
    user?: User
}
