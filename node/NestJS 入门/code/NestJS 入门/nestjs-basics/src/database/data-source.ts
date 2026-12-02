import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import configuration from '../config/configuration';
import { User } from '../modules/users/entities/user.entity';
import { Order } from '../modules/orders/entities/order.entity';
import { OrderItem } from '../modules/orders/entities/order-item.entity';
import { BalanceLog } from '../modules/orders/entities/balance-log.entity';
import { Product } from '../modules/products/entities/product.entity';
import { DemoNote } from '../modules/notes/entities/demo-note.entity';

const config = configuration();

// TypeORM CLI 用的 DataSource：导出名固定，迁移命令通过 -d 指向本文件
export const AppDataSource = new DataSource({
  type: 'mysql',
  host: config.database.host,
  port: config.database.port,
  username: config.database.username,
  password: config.database.password,
  database: config.database.database,
  charset: 'utf8mb4',
  // mysql2 新版默认拒绝无 TLS 的 caching_sha2_password 公钥交换，本地容器需要显式放开
  extra: { allowPublicKeyRetrieval: true },
  // autoLoadEntities 是 Nest 封装，CLI 看不到 Nest 容器，所以这里显式列出；
  // 实体类从各业务模块 import，database 目录只负责连接与迁移
  entities: [User, Order, OrderItem, BalanceLog, Product, DemoNote],
  migrations: [join(__dirname, 'migrations/*.{ts,js}').replace(/\\/g, '/')],
  migrationsTableName: 'migrations',
  synchronize: false,
  logging: ['error', 'migration'],
});
