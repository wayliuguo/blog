import { DynamicModule, Module } from '@nestjs/common'
import Redis from 'ioredis'
import { RedisService } from './redis.service'

export interface RedisModuleOptions {
    host: string
    port: number
    password?: string
}

// Redis 动态模块：forRoot 传连接参数，容器里拿到的是同一个 ioredis 客户端单例
@Module({})
export class RedisModule {
    static forRoot(options: RedisModuleOptions): DynamicModule {
        return {
            module: RedisModule,
            providers: [
                {
                    provide: 'REDIS_OPTIONS',
                    useValue: options
                },
                {
                    provide: 'REDIS_CLIENT',
                    // useFactory 建连接：连接池/客户端这类"有副作用的资源"都走工厂提供器
                    useFactory: () =>
                        new Redis({
                            host: options.host,
                            port: options.port,
                            password: options.password,
                            lazyConnect: false,
                            maxRetriesPerRequest: 2
                        }),
                    inject: []
                },
                RedisService
            ],
            exports: [RedisService]
        }
    }
}
