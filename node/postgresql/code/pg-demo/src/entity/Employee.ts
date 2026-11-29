import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm'

@Entity('employees')
export class Employee {
    @PrimaryGeneratedColumn()
    id!: number

    @Column({ name: 'name', type: 'text' })
    name!: string

    // 自引用关系：manager_id 指向本表（递归 CTE 演示的数据基础）
    @Column({ name: 'manager_id', type: 'integer', nullable: true })
    managerId!: number | null

    @ManyToOne(() => Employee, employee => employee.reports, { nullable: true })
    @JoinColumn({ name: 'manager_id' })
    manager!: Employee | null

    reports?: Employee[]
}
