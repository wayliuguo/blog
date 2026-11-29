import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm'

@Entity('jobs')
export class Job {
    @PrimaryGeneratedColumn()
    id!: number

    // JSONB：PG 的半结构化类型，TypeORM 直接映射对象
    @Column({ name: 'payload', type: 'jsonb' })
    payload!: Record<string, unknown>

    @Column({ name: 'status', type: 'text', default: 'pending' })
    status!: string

    @Column({ name: 'locked_by', type: 'text', nullable: true })
    lockedBy!: string | null

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt!: Date
}
