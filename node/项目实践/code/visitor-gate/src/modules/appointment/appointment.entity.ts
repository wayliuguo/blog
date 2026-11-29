import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, VersionColumn } from 'typeorm'
import { User } from '../user/user.entity'
import { Visitor } from '../visitor/visitor.entity'

export const APPOINTMENT_STATUS = {
    PENDING: 'pending',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    CHECKED_IN: 'checked_in',
    EXPIRED: 'expired',
    ARCHIVED: 'archived'
} as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUS)[keyof typeof APPOINTMENT_STATUS]

@Entity('appointments')
@Index('idx_department_status', ['departmentId', 'status'])
export class Appointment {
    @PrimaryGeneratedColumn({ type: 'int' })
    id!: number

    /**
     * 关系列：显式 @Column + @JoinColumn 指向同一列（标准模式）。
     * 注意 JoinColumn 的 name 必须与 @Column 的 name 一致——写错名会生成第二个列，
     * SELECT 直接报 Unknown column（本项目踩过的坑）。
     */
    @Column({ name: 'visitor_id', type: 'int' })
    visitorId!: number

    /** 接待员工（发起人） */
    @Column({ name: 'host_id', type: 'int' })
    hostId!: number

    /** 到访部门：数据权限按它划分（员工只能看本部门预约） */
    @Column({ name: 'department_id', type: 'int' })
    departmentId!: number

    @ManyToOne(() => Visitor)
    @JoinColumn({ name: 'visitor_id' })
    visitor?: Visitor

    @ManyToOne(() => User)
    @JoinColumn({ name: 'host_id' })
    host?: User

    @Column({ type: 'varchar', length: 255 })
    purpose!: string

    @Column({ name: 'visit_start', type: 'datetime' })
    visitStart!: Date

    @Column({ name: 'visit_end', type: 'datetime' })
    visitEnd!: Date

    /** 状态机：pending → approved/rejected → checked_in；→ expired → archived */
    @Column({ type: 'varchar', length: 16, default: APPOINTMENT_STATUS.PENDING })
    status!: AppointmentStatus

    /** 乐观锁：并发审批只有一方能提交成功 */
    @VersionColumn({ type: 'int', default: 1 })
    version!: number

    @Column({ name: 'approved_by', type: 'int', nullable: true })
    approvedBy!: number | null

    @Column({ name: 'approved_at', type: 'datetime', nullable: true })
    approvedAt!: Date | null

    @Column({ name: 'checked_in_at', type: 'datetime', nullable: true })
    checkedInAt!: Date | null

    /** 已发送到访提醒的时间：幂等标记，防止重复提醒 */
    @Column({ name: 'reminded_at', type: 'datetime', nullable: true })
    remindedAt!: Date | null
}
