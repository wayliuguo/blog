import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDataSourceOptions } from './database.options';

// ConfigModule 是 @Global，这里直接注入 ConfigService；真实连接 mysql_demo，启动时跑迁移
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => buildDataSourceOptions(config),
    }),
  ],
})
export class DatabaseModule {}
