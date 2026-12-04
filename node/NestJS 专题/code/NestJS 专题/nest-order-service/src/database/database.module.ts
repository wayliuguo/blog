import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

// TypeORM 连接唯一出口：autoLoadEntities 让 forFeature 注册的实体自动挂上来，
// migrationsRun 让启动时自动跑迁移（表结构永不用 synchronize）
// TypeOrmCoreModule 自带 @Global：forRootAsync 之后 DataSource 在任何模块都能直接注入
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
        // migrationsRun 只执行 migrations 列出的文件：漏了这个 glob，启动补跑就是静默空转
        migrations: [__dirname + '/migrations/*.{ts,js}'],
        migrationsRun: true,
        logging: config.get('database.logging'), // SQL 日志开关（.env 的 DB_LOGGING）
        maxQueryExecutionTime: config.get('database.maxQueryExecutionTime'),
        extra: { allowPublicKeyRetrieval: true },
      }),
    }),
  ],
})
export class DatabaseModule {}
