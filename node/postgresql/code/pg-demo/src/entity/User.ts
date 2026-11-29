import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm'
import { Order } from './Order'

@Entity('users')
export class User {
    @PrimaryGeneratedColumn()
    id!: number

    @Column({ name: 'name', type: 'text' })
    name!: string

    @Column({ name: 'email', type: 'text', unique: true })
    email!: string

    @Column({ name: 'level', type: 'integer', default: 1 })
    level!: number

    @OneToMany(() => Order, order => order.user)
    orders!: Order[]
}
