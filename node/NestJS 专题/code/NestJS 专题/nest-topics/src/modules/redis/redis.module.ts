import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisController } from './redis.controller';
import { RedisControllerService } from './redis-controller.service';
import { RedisService } from './redis.service';

// 自定义 Provider 用工厂创建 ioredis 实例：业务代码只依赖 RedisService，不直接碰 ioredis 构造
@Global()
@Module({
  controllers: [RedisController],
  providers: [
    RedisControllerService,
    {
      provide: 'REDIS_CLIENT',
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis({
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          lazyConnect: false,
          maxRetriesPerRequest: 2,
        }),
    },
    RedisService,
  ],
  exports: [RedisService, 'REDIS_CLIENT'],
})
export class RedisModule {}
