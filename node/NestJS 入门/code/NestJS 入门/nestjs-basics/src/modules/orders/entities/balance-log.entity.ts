import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('balance_log')
export class BalanceLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @Column({ name: 'change_amount', type: 'decimal', precision: 10, scale: 2 })
  changeAmount!: string;

  @Column({ type: 'varchar', length: 16 })
  type!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
