import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { Department } from '../department/department.entity'

@Entity('users')
export class User {
    @PrimaryGeneratedColumn({ type: 'int' })
    id!: number

    @Column({ type: 'varchar', length: 64, unique: true })
    username!: string

    @Column({ name: 'password_hash', type: 'varchar', length: 128, select: false })
    passwordHash!: string

    @Column({ name: 'real_name', type: 'varchar', length: 64 })
    realName!: string

    /** employee / admin / guard */
    @Column({ type: 'varchar', length: 16 })
    role!: string

    /**
     * 关系列：显式 @Column + 同名 @JoinColumn。
     * 门卫没有部门（NULL），数据权限按此划分。
     */
    @Column({ name: 'department_id', type: 'int', nullable: true })
    departmentId!: number | null

    @ManyToOne(() => Department)
    @JoinColumn({ name: 'department_id' })
    department?: Department
}
