import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule as NestThrottlerModule,
  ThrottlerModuleOptions,
} from '@nestjs/throttler';
import { ThrottleController } from './throttle.controller';

// 全局限流：60 秒 100 次；ThrottlerGuard 注册为全局守卫，演示路由再用 @Throttle 收紧
@Module({
  imports: [
    NestThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService): ThrottlerModuleOptions => ({
        throttlers: [
          {
            ttl: Number(config.get('throttle.ttl') ?? 60),
            limit: Number(config.get('throttle.limit') ?? 100),
          },
        ],
      }),
    }),
  ],
  controllers: [ThrottleController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class ThrottleModule {}
