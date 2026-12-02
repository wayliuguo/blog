import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AppController } from './app.controller';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuthGuard } from './common/guards/auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggerMiddleware } from './common/middlewares/logger.middleware';
import { ParseIdPipe } from './common/pipes/parse-id.pipe';
import { ConfigModule } from './config/config.module';
import { GreetingService } from './demo/greeting/greeting.service';
import { LifecycleDemoService } from './demo/lifecycle/lifecycle-demo.service';
import { OrdersModule } from './modules/orders/orders.module';
import { UsersModule } from './modules/users/users.module';
import { CacheModule } from './shared/cache/cache.module';

@Module({
  imports: [
    ConfigModule,
    CacheModule.forRoot({ ttl: 60 }), // 教学用内存动态模块（真实缓存见专题的 Redis 集成）
    UsersModule,
    OrdersModule, // 业务模块，它自己 imports 了 UsersModule
  ],
  controllers: [AppController],
  providers: [
    GreetingService,
    LifecycleDemoService,
    { provide: 'GREETING', useClass: GreetingService },
    {
      provide: 'APP_META',
      useFactory: (config: ConfigService) => ({
        env: config.get<string>('app.env'),
        port: config.get<number>('app.port'),
      }),
      inject: [ConfigService],
    },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_PIPE, useClass: ParseIdPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
