import { ConfigService } from '@nestjs/config'
import { TypeOrmModuleOptions } from '@nestjs/typeorm'
import { join } from 'node:path'

// 连接参数全部来自 config/configuration.ts，这里只做 TypeORM 侧的装配
export function buildDataSourceOptions(config: ConfigService): TypeOrmModuleOptions {
    return {
        type: 'mysql',
        host: config.get<string>('database.host'),
        port: config.get<number>('database.port'),
        username: config.get<string>('database.username'),
        password: config.get<string>('database.password'),
        database: config.get<string>('database.database'),
        entities: [join(__dirname, 'entities/*.entity{.ts,.js}')],
        // 开发环境自动同步表结构；生产环境为 false，改表一律走 Migration
        synchronize: config.get<boolean>('database.synchronize')
    }
}
