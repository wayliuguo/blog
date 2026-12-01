import { DynamicModule, Global, Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import Redis, { RedisOptions } from 'ioredis'
import { REDIS_CLIENT } from './redis.constants'
import { RedisService } from './redis.service'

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
                            host: config.get<string>('REDIS_HOST') || '127.0.0.1',
                            port: Number(config.get('REDIS_PORT')) || 6379,
                            db: Number(config.get('REDIS_DB')) || 0,
                            keyPrefix: config.get<string>('REDIS_KEY_PREFIX') || 'demo:',
                            retryStrategy: times => Math.min(times * 200, 2000)
                        }
                        const password = config.get<string>('REDIS_PASSWORD')
                        if (password) options.password = password

                        const client = new Redis(options)
                        client.on('connect', () => console.log('[redis] 已连接'))
                        client.on('error', err => console.error('[redis] 连接出错：', err.message))
                        return client
                    }
                },
                RedisService
            ],
            exports: [REDIS_CLIENT, RedisService]
        }
    }
}
