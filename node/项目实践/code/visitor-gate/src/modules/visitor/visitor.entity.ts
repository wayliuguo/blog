import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

@Entity('visitors')
export class Visitor {
    @PrimaryGeneratedColumn({ type: 'int' })
    id!: number

    @Column({ type: 'varchar', length: 64 })
    name!: string

    @Column({ type: 'varchar', length: 20 })
    @Index()
    phone!: string

    /** 证件号脱敏存储：只保留前 6 后 4 */
    @Column({ name: 'id_number', type: 'varchar', length: 32, nullable: true })
    idNumber!: string | null

    /** 访客照片：上传接口返回的相对路径 */
    @Column({ name: 'photo_url', type: 'varchar', length: 512, nullable: true })
    photoUrl!: string | null
}
