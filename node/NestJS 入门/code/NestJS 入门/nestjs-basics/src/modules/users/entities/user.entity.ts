import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  VersionColumn,
} from 'typeorm';
import { Order } from '../../orders/entities/order.entity';

// 字段与 mysql_demo.users 一一对应：id 是 bigint，JS 侧用 string 接
@Entity('users')
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 191, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 64 })
  username!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone!: string | null;

  @Column({ type: 'int', nullable: true })
  age!: number | null;

  /** 1=正常 2=冻结 3=注销 */
  @Column({ type: 'tinyint', default: 1 })
  status!: number;

  /** DECIMAL 在 mysql2 里是字符串，避免浮点精度丢失 */
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  balance!: string;

  @VersionColumn({ default: 1 })
  version!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @OneToMany(() => Order, (order) => order.user)
  orders?: Order[];
}
