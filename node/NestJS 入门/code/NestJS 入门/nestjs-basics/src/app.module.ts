import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core'
import { AppController } from './app.controller'
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter'
import { AuthGuard } from './common/guards/auth.guard'
import { RolesGuard } from './common/guards/roles.guard'
import { TransformInterceptor } from './common/interceptors/transform.interceptor'
import { LoggerMiddleware } from './common/middlewares/logger.middleware'
import { ParseIdPipe } from './common/pipes/parse-id.pipe'
import { ConfigModule } from './config/config.module'
import { GreetingService } from './demo/greeting/greeting.service'
import { LifecycleDemoService } from './demo/lifecycle/lifecycle-demo.service'
import { OrdersModule } from './modules/orders/orders.module'
import { UsersModule } from './modules/users/users.module'
import { CacheModule } from './shared/cache/cache.module'

@Module({
    imports: [
        ConfigModule, // @nestjs/config 包装：isGlobal，所有模块不用 imports 也能注入 ConfigService
        CacheModule.forRoot({ ttl: 60 }), // 动态模块：把配置在导入时传进去
        UsersModule, // 业务模块
        OrdersModule // 业务模块，它自己 imports 了 UsersModule
    ],
    controllers: [AppController],
    providers: [
        GreetingService,
        LifecycleDemoService, // 生命周期钩子演示：启动与关闭时看 console
        // useClass：Token 是字符串 'GREETING'，Nest 会 new GreetingService() 后挂到这个 Token 上
        { provide: 'GREETING', useClass: GreetingService },
        // useFactory：需要运行时逻辑（或异步）时用，inject 声明工厂函数的依赖
        {
            provide: 'DB_CONNECTION',
            useFactory: (config: ConfigService) => ({ host: config.get('database.host') }),
            inject: [ConfigService]
        },
        // 全局组件推荐用 Provider 形式注册：可以注入依赖；数组顺序就是执行顺序
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
        { provide: APP_PIPE, useClass: ParseIdPipe },
        { provide: APP_FILTER, useClass: AllExceptionsFilter }
    ]
})
export class AppModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
        consumer.apply(LoggerMiddleware).forRoutes('*') // 对所有路由生效
    }
}
