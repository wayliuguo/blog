import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// TypeORM 连接唯一出口：autoLoadEntities 让 forFeature 注册的实体自动挂上来，
// migrationsRun 让启动时自动跑迁移（表结构永不用 synchronize）
// @Global：DB_SOURCE / DataSource 在任何模块都能直接注入，业务模块不用逐个 import
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql' as const,
        host: config.get<string>('database.host'),
        port: config.get<number>('database.port'),
        username: config.get<string>('database.username'),
        password: config.get<string>('database.password'),
        database: config.get<string>('database.database'),
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: true,
        extra: { allowPublicKeyRetrieval: true },
      }),
    }),
  ],
  providers: [
    // 把 DataSource 暴露出来供演示事务时直接取用
    {
      provide: 'DB_SOURCE',
      useFactory: (dataSource: DataSource) => dataSource,
      inject: [DataSource],
    },
  ],
  exports: ['DB_SOURCE'],
})
export class DatabaseModule {}
