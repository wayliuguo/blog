'use strict'
Object.defineProperty(exports, '__esModule', { value: true })
const microservices_1 = require('@nestjs/microservices')
const core_1 = require('@nestjs/core')
const app_module_1 = require('./app.module')
const app_logger_1 = require('./common/app-logger')
/**
 * 实时协作平台入口（hybrid 应用）：
 *   HTTP 3100 —— 面向用户与 e2e
 *   TCP  3201 —— 内部微服务通道（第 6 篇），生产拆独立进程时只改这里
 *
 * bufferLogs: true 让启动阶段的日志先缓冲，接管日志器之后再统一输出——
 * 这样既能用自定义日志器，又不会像 logger:false 那样把启动失败的异常一起吞掉。
 */
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { bufferLogs: true })
    app.useLogger(app.get(app_logger_1.AppLogger)) // 第 8 篇：用结构化 JSON 日志接管 Nest 全部内置日志
    app.flushLogs()
    // 第 6 篇：同一进程再挂一条 TCP 微服务通道
    app.connectMicroservice({
        transport: microservices_1.Transport.TCP,
        options: { host: '127.0.0.1', port: 3201 }
    })
    await app.startAllMicroservices()
    await app.listen(Number(process.env.PORT ?? 3100), '127.0.0.1')
    app.get(app_logger_1.AppLogger).log('HTTP=3100 / TCP microservice=3201 已就绪', 'Bootstrap')
}
void bootstrap()
