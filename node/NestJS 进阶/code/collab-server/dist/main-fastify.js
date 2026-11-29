'use strict'
var __createBinding =
    (this && this.__createBinding) ||
    (Object.create
        ? function (o, m, k, k2) {
              if (k2 === undefined) k2 = k
              var desc = Object.getOwnPropertyDescriptor(m, k)
              if (!desc || ('get' in desc ? !m.__esModule : desc.writable || desc.configurable)) {
                  desc = {
                      enumerable: true,
                      get: function () {
                          return m[k]
                      }
                  }
              }
              Object.defineProperty(o, k2, desc)
          }
        : function (o, m, k, k2) {
              if (k2 === undefined) k2 = k
              o[k2] = m[k]
          })
var __setModuleDefault =
    (this && this.__setModuleDefault) ||
    (Object.create
        ? function (o, v) {
              Object.defineProperty(o, 'default', { enumerable: true, value: v })
          }
        : function (o, v) {
              o['default'] = v
          })
var __importStar =
    (this && this.__importStar) ||
    (function () {
        var ownKeys = function (o) {
            ownKeys =
                Object.getOwnPropertyNames ||
                function (o) {
                    var ar = []
                    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k
                    return ar
                }
            return ownKeys(o)
        }
        return function (mod) {
            if (mod && mod.__esModule) return mod
            var result = {}
            if (mod != null)
                for (var k = ownKeys(mod), i = 0; i < k.length; i++)
                    if (k[i] !== 'default') __createBinding(result, mod, k[i])
            __setModuleDefault(result, mod)
            return result
        }
    })()
Object.defineProperty(exports, '__esModule', { value: true })
const common_1 = require('@nestjs/common')
const platform_fastify_1 = require('@nestjs/platform-fastify')
const core_1 = require('@nestjs/core')
const app_module_1 = require('./app.module')
const app_logger_1 = require('./common/app-logger')
/**
 * 同一份 AppModule，换成 Fastify 平台（对照 main.ts 的 Express 版）。
 * 业务代码零改动：网关、队列、定时任务、微服务、限流全部照常工作。
 *
 * 运行：node dist/main-fastify.js（HTTP 3101 / TCP 3201）
 */
async function bootstrap() {
    const app = await core_1.NestFactory.create(
        app_module_1.AppModule,
        new platform_fastify_1.FastifyAdapter({
            trustProxy: true, // 反向代理后取真实 IP（限流中间件按 IP 计数，依赖这一行）
            bodyLimit: 1024 * 1024 // 请求体上限 1MB
        }),
        { bufferLogs: true }
    )
    app.useLogger(app.get(app_logger_1.AppLogger))
    app.flushLogs()
    // ValidationPipe 在 Fastify 下照常可用（装饰器校验与平台无关）
    app.useGlobalPipes(new common_1.ValidationPipe({ transform: true, whitelist: true }))
    // 微服务通道与 Express 版完全一致（与 HTTP 平台无关）
    const { Transport } = await Promise.resolve().then(() => __importStar(require('@nestjs/microservices')))
    app.connectMicroservice({
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: 3202 }
    })
    await app.startAllMicroservices()
    await app.listen(3101, '127.0.0.1')
    app.get(app_logger_1.AppLogger).log('Fastify: HTTP=3101 / TCP=3202 已就绪', 'Bootstrap')
}
void bootstrap()
