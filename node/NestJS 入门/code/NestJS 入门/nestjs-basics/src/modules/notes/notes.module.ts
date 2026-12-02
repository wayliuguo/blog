import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DemoNote } from './entities/demo-note.entity';

// 迁移演示表对应的实体归属 notes 模块，不属于 database 基础设施目录
@Module({
  imports: [TypeOrmModule.forFeature([DemoNote])],
})
export class NotesModule {}
