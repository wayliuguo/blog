import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis, { RedisOptions } from 'ioredis';
import { ConfigModule } from '../../config/config.module';
import { REDIS_CLIENT } from './redis.constants';
import { RedisService } from './redis.service';

// 真实 Redis 连接：工厂提供器建单例客户端，全局可注入
@Global()
@Module({})
export class RedisModule {
  static forRoot(): DynamicModule {
    return {
      module: RedisModule,
      imports: [ConfigModule],
      providers: [
        {
          provide: REDIS_CLIENT,
          inject: [ConfigService],
          useFactory: (config: ConfigService): Redis => {
            const options: RedisOptions = {
              host: config.get<string>('redis.host'),
              port: config.get<number>('redis.port'),
              db: config.get<number>('redis.db'),
              keyPrefix: config.get<string>('redis.keyPrefix') || 'demo:',
              maxRetriesPerRequest: 2,
              retryStrategy: (times) => Math.min(times * 200, 2000),
            };
            const password = config.get<string>('redis.password');
            if (password) options.password = password;
            const client = new Redis(options);
            client.on('connect', () => console.log('[redis] 已连接'));
            client.on('error', (err) =>
              console.error('[redis] 出错：', err.message),
            );
            return client;
          },
        },
        RedisService,
      ],
      exports: [REDIS_CLIENT, RedisService],
    };
  }
}
