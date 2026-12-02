import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController, AdminController],
  providers: [UsersService],
  exports: [UsersService], // 导出给其他模块使用的提供器
})
export class UsersModule {}
