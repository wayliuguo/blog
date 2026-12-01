import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { env } from './config/env'
import { User } from './entity/User'
import { Product } from './entity/Product'
import { Order } from './entity/Order'
import { OrderItem } from './entity/OrderItem'
import { BalanceLog } from './entity/BalanceLog'
import { DemoNote } from './entity/DemoNote'

/**
 * DataSource = 连接池 + 实体注册表 + 迁移配置，一个应用通常只有一个实例。
 * 连接参数统一从 config/env 读取；表结构已由《进阶篇》建好，这里不再建表。
 * 注意：导出名必须叫 dataSource——这是 TypeORM CLI 的约定，
 * 且本文件只能有这一个 DataSource 导出（多个会导致 CLI 报错）。
 */
export const dataSource = new DataSource({
    type: 'mysql',
    host: env.db.host,
    port: env.db.port,
    username: env.db.user,
    password: env.db.password,
    database: env.db.name,
    // 连接池参数（mysql2 池直通）：按机器与业务压力调，不是越大越好
    poolSize: 10,
    entities: [User, Product, Order, OrderItem, BalanceLog, DemoNote],
    // synchronize 只适合本地调试：生产必须关掉，结构变更一律走迁移（见 migration/ 目录）
    synchronize: false,
    // 迁移文件用 glob：migration:generate 生成的新文件无需手动登记即可被 CLI 发现
    migrations: [__dirname + '/migration/**/*{.ts,.js}'],
    logging: ['error', 'migration']
})
