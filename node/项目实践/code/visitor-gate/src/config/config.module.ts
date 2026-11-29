import { Module } from '@nestjs/common'
import { ConfigModule as NestConfigModule } from '@nestjs/config'

/**
 * 配置模块：@nestjs/config 读 .env，isGlobal 让业务模块直接注入 ConfigService。
 * 环境变量清单见 .env.example。
 */
@Module({
    imports: [
        NestConfigModule.forRoot({
            isGlobal: true,
            expandVariables: true
        })
    ]
})
export class ConfigModule {}
