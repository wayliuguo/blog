import {
  CacheModule as NestCacheModule,
  CacheModuleOptions,
} from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { createKeyv } from '@keyv/redis';
import { Global, Module } from '@nestjs/common';
import { Keyv } from 'keyv';
import { CacheDemoController } from './cache.controller';
import { CacheDemoService } from './cache-demo.service';

// 官方缓存模块：CacheManager 配 Keyv-Redis 存储层（连专题专用 Redis 6380）
@Global()
@Module({
  imports: [
    NestCacheModule.registerAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService): CacheModuleOptions => {
        const keyv = new Keyv({
          store: createKeyv(
            `redis://${config.get<string>('redis.host') ?? '127.0.0.1'}:${
              config.get<number>('redis.port') ?? 6380
            }`,
          ),
          namespace: 'topics:cache',
        });
        return { stores: [keyv] };
      },
    }),
  ],
  controllers: [CacheDemoController],
  providers: [CacheDemoService],
  exports: [NestCacheModule],
})
export class CacheDemoModule {}
