import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm'

@Entity('departments')
export class Department {
    @PrimaryGeneratedColumn({ type: 'int' })
    id!: number

    @Column({ type: 'varchar', length: 64, unique: true })
    name!: string
}
