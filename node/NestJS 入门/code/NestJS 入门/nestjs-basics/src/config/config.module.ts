import { Module } from '@nestjs/common'
import { ConfigModule as NestConfigModule } from '@nestjs/config'
import configuration from './configuration'

// forRoot 干三件事：按 NODE_ENV 选 .env 文件、把 configuration() 的返回值挂进容器、
// isGlobal 让所有模块不用 imports 也能注入 ConfigService
@Module({
    imports: [
        NestConfigModule.forRoot({
            isGlobal: true,
            envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
            load: [configuration],
            cache: true
        })
    ],
    exports: [NestConfigModule]
})
export class ConfigModule {}
