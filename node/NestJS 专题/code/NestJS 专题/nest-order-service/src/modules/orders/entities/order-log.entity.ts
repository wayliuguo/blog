import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// 订单状态流水：created / paid / shipped / closed，与订单同事务写入
@Entity('order_logs')
export class OrderLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'order_id', type: 'int' })
  orderId: number;

  @Column({ length: 32 })
  action: string;

  // 列可空但类型必须写死 string：`string | null` 会让 reflect-metadata 推出 Object，
  // TypeORM 认不出数据类型直接报 DataTypeNotSupportedError
  @Column({ type: 'varchar', length: 255, nullable: true })
  detail: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
