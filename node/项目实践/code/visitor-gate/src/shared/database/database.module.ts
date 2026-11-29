import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Department } from '../../modules/department/department.entity'
import { User } from '../../modules/user/user.entity'
import { Visitor } from '../../modules/visitor/visitor.entity'
import { Appointment } from '../../modules/appointment/appointment.entity'
import { CheckinRecord } from '../../modules/checkin/checkin-record.entity'

/**
 * TypeORM 数据库模块：synchronize 必须 false，表结构由 sql/schema.sql 管理
 * （迁移的工程化见《MySQL 操作篇》）。实体在此集中注册。
 */
@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            useFactory: () => ({
                type: 'mysql' as const,
                host: process.env.DB_HOST ?? '127.0.0.1',
                port: Number(process.env.DB_PORT ?? 3306),
                username: process.env.DB_USER ?? 'root',
                password: process.env.DB_PASSWORD ?? 'root',
                database: process.env.DB_NAME ?? 'visitor_gate',
                entities: [Department, User, Visitor, Appointment, CheckinRecord],
                synchronize: false,
                logging: ['error'],
                charset: 'utf8mb4_unicode_ci'
            })
        }),
        TypeOrmModule.forFeature([Department, User, Visitor, Appointment, CheckinRecord])
    ],
    exports: [TypeOrmModule]
})
export class DatabaseModule {}
