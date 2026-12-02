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
import { DatabaseModule } from './database/database.module';
import { GreetingService } from './demo/greeting/greeting.service';
import { LifecycleDemoService } from './demo/lifecycle/lifecycle-demo.service';
import { OrdersModule } from './modules/orders/orders.module';
import { UsersModule } from './modules/users/users.module';
import { CacheModule } from './shared/cache/cache.module';
import { RedisModule } from './shared/redis/redis.module';
import { ProductsModule } from './modules/products/products.module';
import { NotesModule } from './modules/notes/notes.module';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    RedisModule.forRoot(), // 真实 Redis 连接，全局可注入
    CacheModule.forRoot({ ttl: 60 }), // 教学用内存动态模块（业务缓存走 Redis）
    UsersModule,
    OrdersModule,
    ProductsModule,
    NotesModule,
  ],
  controllers: [AppController],
  providers: [
    GreetingService,
    LifecycleDemoService,
    { provide: 'GREETING', useClass: GreetingService },
    {
      provide: 'DB_CONNECTION',
      useFactory: (config: ConfigService) => ({
        host: config.get<string>('database.host'),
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
