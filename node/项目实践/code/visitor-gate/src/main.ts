import { ValidationPipe, Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { HttpExceptionFilter } from './common/filters/http-exception.filter'
import { TransformInterceptor } from './common/interceptors/transform.interceptor'

async function bootstrap() {
    const app = await NestFactory.create(AppModule)
    const logger = new Logger('Bootstrap')

    // 全局前缀，e2e 与前端统一走 /api
    app.setGlobalPrefix('api')

    // 全局校验管道：DTO 白名单 + 类型转换
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true, // 剔除 DTO 未声明的字段，防止恶意字段覆写
            transform: true // 按装饰器类型自动转换（query 里的字符串数字）
        })
    )

    // 统一响应包装 + 统一异常格式（顺序：Filter 最先注册）
    app.useGlobalFilters(new HttpExceptionFilter())
    app.useGlobalInterceptors(new TransformInterceptor())

    const config = new DocumentBuilder()
        .setTitle('访客预约门禁系统')
        .setDescription('《项目实践》配套工程：预约 / 审批 / 核销 / 推送全链路')
        .addBearerAuth()
        .build()
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config))

    await app.listen(Number(process.env.PORT ?? 3100))
    logger.log(`主应用已启动: http://localhost:${process.env.PORT ?? 3100}/api`)
    logger.log(`Swagger: http://localhost:${process.env.PORT ?? 3100}/docs`)
}
bootstrap()
