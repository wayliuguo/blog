import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { User } from './user.entity'
import { UserController } from './user.controller'

/** 用户模块：User 实体的 Repository 在本模块注册 */
@Module({
    imports: [TypeOrmModule.forFeature([User])],
    controllers: [UserController]
})
export class UserModule {}
