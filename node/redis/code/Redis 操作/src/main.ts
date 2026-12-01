import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap() {
    const app = await NestFactory.create(AppModule)
    app.enableShutdownHooks()
    const port = Number(process.env.PORT) || 3002
    await app.listen(port)
    console.log(`Redis 操作示例已启动：http://localhost:${port}`)
}
bootstrap()
