import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { join } from 'node:path';

// 连接参数与迁移位置在这里装配；实体交给各业务模块 forFeature 声明，synchronize 永远关掉
export function buildDataSourceOptions(
  config: ConfigService,
): TypeOrmModuleOptions {
  return {
    type: 'mysql',
    host: config.get<string>('database.host'),
    port: config.get<number>('database.port'),
    username: config.get<string>('database.username'),
    password: config.get<string>('database.password'),
    database: config.get<string>('database.database'),
    charset: 'utf8mb4',
    // caching_sha2_password 无 TLS 时需要允许取公钥（本地容器场景）
    extra: { allowPublicKeyRetrieval: true },
    // 只加载各模块 forFeature 声明过的实体，模块边界才是真的
    autoLoadEntities: true,
    migrations: [join(__dirname, 'migrations/*.{ts,js}').replace(/\\/g, '/')],
    migrationsTableName: 'migrations',
    migrationsRun: config.get<boolean>('database.migrationsRun') ?? true,
    synchronize: false,
    poolSize: 10,
    timezone: '+08:00',
  };
}
