import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm'

/**
 * 迁移演示实体：本身不参与业务接口，专门用来演示
 * migration:generate（对比实体与库结构自动生成迁移）→ run → revert 全流程。
 */
@Entity('demo_notes', { comment: '迁移演示表' })
export class DemoNote {
    @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
    id!: number

    @Column({ type: 'varchar', length: 128 })
    title!: string

    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date
}
