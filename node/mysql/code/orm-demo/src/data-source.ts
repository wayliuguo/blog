import 'reflect-metadata'
import * as dotenv from 'dotenv'
import { DataSource } from 'typeorm'
import { User } from './entity/User'
import { Product } from './entity/Product'
import { Order } from './entity/Order'
import { OrderItem } from './entity/OrderItem'
import { BalanceLog } from './entity/BalanceLog'

dotenv.config()

/**
 * DataSource = 连接池 + 实体注册表 + 迁移配置，一个应用通常只有一个实例。
 * 连接参数走 .env（与《MySQL 基础》的 mysql2 脚本同一套账号）。
 */
export const AppDataSource = new DataSource({
    type: 'mysql',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME ?? 'mysql_demo',
    // 连接池参数（mysql2 池直通）：按机器与业务压力调，不是越大越好
    poolSize: 10,
    entities: [User, Product, Order, OrderItem, BalanceLog],
    // synchronize 只适合本地调试：每次启动对比实体与表结构自动改表，生产必须关掉，改用迁移
    synchronize: false,
    logging: ['error', 'schema'],
    charset: 'utf8mb4_unicode_ci'
})

/** 各演示脚本共用的初始化入口 */
export async function bootstrap(): Promise<DataSource> {
    if (!AppDataSource.isInitialized) {
        await AppDataSource.initialize()
    }
    return AppDataSource
}
