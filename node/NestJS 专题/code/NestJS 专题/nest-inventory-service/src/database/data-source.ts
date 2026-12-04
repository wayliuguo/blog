import 'reflect-metadata';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';

// CLI 迁移专用数据源（nest build 后由 typeorm CLI 通过 -d 指向 dist 里的本文件）
config();

export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3307),
  username: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? 'root',
  database: process.env.DB_NAME ?? 'nest_inventory',
  entities: [__dirname + '/../modules/**/entities/*.entity.js'],
  migrations: [__dirname + '/migrations/*.{ts,js}'],
  // mysql2 caching_sha2_password 需要公钥交换，透传给驱动
  extra: { allowPublicKeyRetrieval: true },
});
