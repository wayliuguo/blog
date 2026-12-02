import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

// 由真实迁移 CreateDemoNotes 建表，用来演示 migration:run / revert
@Entity('demo_notes')
export class DemoNote {
  @PrimaryGeneratedColumn({ type: 'int' })
  id!: number;

  @Column({ type: 'varchar', length: 128 })
  title!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
