import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, VersionColumn } from 'typeorm'

@Entity('products', { comment: '商品表' })
export class Product {
    @PrimaryGeneratedColumn({ type: 'bigint' })
    id!: string

    @Column({ type: 'varchar', length: 128 })
    name!: string

    @Column({ type: 'decimal', precision: 10, scale: 2, default: 0.0 })
    price!: string

    /** 库存：低区分度 + 更新极频繁，刻意不建索引（反面教材，见进阶篇） */
    @Column({ type: 'int', default: 0 })
    stock!: number

    @VersionColumn({ type: 'int', default: 1 })
    version!: number

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date
}
