import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import configuration from './configuration';

// 按 NODE_ENV 选 .env，load 配置工厂；@Global() 让 TypeOrmCoreModule 等框架内部模块也能注入 ConfigService
@Global()
@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
      load: [configuration],
      cache: true,
    }),
  ],
  exports: [NestConfigModule],
})
export class ConfigModule {}
