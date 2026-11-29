import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm'
import { Appointment } from '../appointment/appointment.entity'

@Entity('checkin_records')
export class CheckinRecord {
    @PrimaryGeneratedColumn({ type: 'int' })
    id!: number

    @Column({ name: 'appointment_id', type: 'int' })
    appointmentId!: number

    /** 核销门卫 */
    @Column({ name: 'guard_id', type: 'int' })
    guardId!: number

    /** 核销方式：qrcode */
    @Column({ type: 'varchar', length: 16, default: 'qrcode' })
    method!: string

    @Column({ name: 'checked_at', type: 'datetime' })
    checkedAt!: Date
}
