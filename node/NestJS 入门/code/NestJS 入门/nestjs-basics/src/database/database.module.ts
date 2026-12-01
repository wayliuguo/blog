import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { buildDataSourceOptions } from './database.options'

// 需要本地 MySQL 才能启动。演示工程默认不把它加进 AppModule，
// 配好数据库后加进 AppModule 的 imports 即可。
@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => buildDataSourceOptions(config)
        })
    ]
})
export class DatabaseModule {}
