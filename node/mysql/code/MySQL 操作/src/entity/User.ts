import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, VersionColumn } from 'typeorm'
import { Order } from './Order'

@Entity('users', { comment: '用户表' })
export class User {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    /** 登录账号，全局唯一（对应表上的 UNIQUE KEY uq_email） */
    @Column({ type: 'varchar', length: 191 })
    email!: string

    @Column({ type: 'varchar', length: 64 })
    username!: string

    @Column({ type: 'varchar', length: 20, nullable: true })
    phone!: string | null

    @Column({ type: 'int', nullable: true })
    age!: number | null

    /** 1=正常 2=冻结 3=注销 */
    @Column({ type: 'tinyint', default: 1 })
    status!: number

    /** decimal 在驱动层返回字符串，避免浮点精度问题 */
    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    balance!: string

    /** 乐观锁版本号：save 时 TypeORM 自动带 version 条件并 +1 */
    @VersionColumn({ type: 'int', default: 1 })
    version!: number

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date

    /** 1:N 反向关系，不落库，只做关联加载（GET /users/:id/orders 的预加载靠它） */
    @OneToMany(() => Order, order => order.user)
    orders?: Order[]
}
