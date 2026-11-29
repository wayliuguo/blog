import 'dotenv/config'
import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { User } from './entity/User'
import { Product } from './entity/Product'
import { Order } from './entity/Order'
import { Employee } from './entity/Employee'
import { Job } from './entity/Job'

// 连接参数全部走 .env，代码里不出现任何明文连接信息
export const AppDataSource = new DataSource({
    type: 'postgres',
    host: process.env.PG_HOST || '127.0.0.1',
    port: Number(process.env.PG_PORT || 5432),
    username: process.env.PG_USER || 'postgres',
    password: process.env.PG_PASSWORD || 'postgres',
    database: process.env.PG_DB || 'pg_demo',
    poolSize: 10,
    // 表结构由 sql/00-schema.sql 统一管理，实体只做映射，不让 ORM 改表
    synchronize: false,
    entities: [User, Product, Order, Employee, Job],
    logging: false
})

export const entities = { User, Product, Order, Employee, Job }
