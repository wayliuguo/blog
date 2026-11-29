# Fastify 02 同一份业务换适配器：改哪几行

上一篇的压测结论是「值得换」，本篇回答「换的成本」。配套工程 `code/collab-server` 里有同一个 AppModule 的两个入口——`main.ts`（Express，3100）与 `main-fastify.ts`（Fastify，3101），**业务模块一个字没改**，8 个模块（网关/队列/定时任务/微服务/缓存/限流/日志/校验）在两个平台下全部照常工作。本篇逐段贴出换平台的全部差异代码，并给出真实运行的验证输出。

> 结论先行：换平台只动「入口文件」，业务层（Controller/Service/Gateway/Provider）零改动。但「平台专属 API」（静态资源、multipart、原生 hook）的签名两边不同，这正是 03 篇迁移坑的源头。

## 入口文件的完整 diff

Express 版入口（`main.ts`）：

```ts
const app = await NestFactory.create(AppModule, { bufferLogs: true })
app.useLogger(app.get(AppLogger))
app.flushLogs()
// ...TCP 微服务 + listen(3100)
```

Fastify 版入口（`src/main-fastify.ts`）：

```ts
import { ValidationPipe } from '@nestjs/common'
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { AppLogger } from './common/app-logger'

/**
 * 同一份 AppModule，换成 Fastify 平台（对照 main.ts 的 Express 版）。
 * 业务代码零改动：网关、队列、定时任务、微服务、限流全部照常工作。
 *
 * 运行：node dist/main-fastify.js（HTTP 3101 / TCP 3201）
 */
async function bootstrap() {
    const app = await NestFactory.create<NestFastifyApplication>(
        AppModule,
        new FastifyAdapter({
            trustProxy: true, // 反向代理后取真实 IP（限流 Guard 按 IP 计数，依赖这一行）
            bodyLimit: 1024 * 1024 // 请求体上限 1MB
        }),
        { bufferLogs: true }
    )
    app.useLogger(app.get(AppLogger))
    app.flushLogs()

    // ValidationPipe 在 Fastify 下照常可用（装饰器校验与平台无关）
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }))
```

逐项对照：

| 差异点 | Express | Fastify |
| --- | --- | --- |
| 泛型 | `NestExpressApplication` | `NestFastifyApplication` |
| 适配器 | 缺省（内置） | 第二个参数 `new FastifyAdapter()` |
| 适配器选项 | 无（express 全默认） | `trustProxy`、`bodyLimit` 等 Fastify 原生选项 |
| `useLogger`/`bufferLogs`/全局管道 | 完全相同 | 完全相同 |

`trustProxy: true` 值得单独说：**限流按 `req.ip` 计数**，Nginx 反代后不设这项的 `req.ip` 全是 `127.0.0.1`——所有用户共享一个 IP 的配额，限流瞬间变成全局熔断。Express 下同样有这个坑（`app.set('trust proxy', true)`），只是位置不同。

## 「与平台无关」的部分有多无关

微服务通道（协作平台 06 篇）在 Fastify 入口里的写法与 Express 版一字不差：

```ts
    // 微服务通道与 Express 版完全一致（与 HTTP 平台无关）
    const { Transport } = await import('@nestjs/microservices')
    app.connectMicroservice({
        transport: Transport.TCP,
        options: { host: '127.0.0.1', port: 3202 }
    })
    await app.startAllMicroservices()

    await app.listen(3101, '127.0.0.1')
    app.get(AppLogger).log('Fastify: HTTP=3101 / TCP=3202 已就绪', 'Bootstrap')
```

`@MessagePattern` 的 TCP 服务端、`ClientsModule` 客户端、Bull 队列、`@nestjs/schedule` 定时任务、WebSocket 网关（`@nestjs/platform-socket.io` 独立于 HTTP 平台）——**这些子系统不经过 HTTP 适配器，天然跨平台**。

启动日志（真实运行输出，`node dist/main-fastify.js`）：

```
{"ts":"...","level":"info","ctx":"NestApplication","msg":"Nest application successfully started"}
{"ts":"...","level":"info","ctx":"Bootstrap","msg":"Fastify: HTTP=3101 / TCP=3202 已就绪"}
```

用 curl 验证两个平台无关的子系统在 Fastify 下活着：

```
GET /stats/snapshot -> 200 {"onlineCount":0,"onlineUserIds":[],"roomCount":10,"ts":...}
GET /remote/stats   -> 200 {"via":"TCP microservice","requester":"http-gateway",...}
```

## 平台专属 API：CORS、静态资源、文件上传

这三类 API 两平台签名不同（摘自配套演示脚本 `code/advanced-lab2/src/08-fastify-platform.ts`）：

**CORS**——Nest 的 `enableCors()` 两边通用，选项直接透传给适配器：

```ts
app.enableCors({
    origin: ['http://localhost:5173'],
    methods: ['GET', 'POST', 'PUT', 'DELETE']
})
```

**静态资源**——签名差异的典型：

```ts
// Express：express.static(root, options)
app.useStaticAssets(UPLOADS, { prefix: '/uploads/' })
// Fastify：@fastify/static 的 register 选项
app.useStaticAssets({ root: UPLOADS, prefix: '/uploads/' })
```

**文件上传**——差异最大的部分。Express 的 `multer` + `FileInterceptor` 组合在 Fastify 下不存在，multipart 要注册官方插件 `@fastify/multipart`：

```ts
await app.register(multipart as any)

// 控制器里直接从请求上取文件，连 FileInterceptor 都不用
@Post('upload')
async upload(@Req() req: any) {
    const file = await req.file()
    const content = await file.toBuffer()
    return { filename: file.filename, size: content.length }
}
```

一个重要踩坑：**不要用 `fastify-multer`**。它内部调用 `addContentTypeParser('multipart', fn)`，而 Fastify 5 要求 content type 是合法 MIME，裸 `multipart` 会被直接拒绝（`FST_ERR_CTP_INVALID_MEDIA_TYPE`）。用官方的 `@fastify/multipart`。

## 验证：同一份业务在两个平台都过 e2e

Express 版（3100）跑全量 e2e 的输出：

```
========== e2e 结果：17/17 通过，用时 18.0s ==========
```

Fastify 版（3101）验证限流 Guard 与微服务（Python 驱动的真实请求序列）：

```
Fastify POST x7: [201, 201, 201, 201, 201, 429, 429]
429 响应体: {"statusCode":429,"message":"建房间太频繁了，4 秒后再试"}
GET /rooms 不受限: 200
GET /remote/stats: {"via":"TCP microservice","requester":"http-gateway",...}
```

前 5 次建房成功、第 6 次起 429、GET 不受影响、TCP 微服务返回正常——**限流、房间、微服务三个子系统在 Fastify 下的行为与 Express 完全一致**。能做到这一点的原因是横切逻辑全部写在 Nest 抽象层（Guard/Interceptor/Service），而不是适配器 API 上——这恰好是 03 篇那个 500 事故的解药，下篇展开。

## 运行方式

```bash
cd code/collab-server
npm run build           # npx tsc
node dist/main.js        # Express 版：HTTP 3100 / TCP 3201
node dist/main-fastify.js # Fastify 版：HTTP 3101 / TCP 3202
```

两个入口可以同时跑（端口错开），方便对着同一份数据做对比。

## 小结

- 换平台只动入口：泛型 + `FastifyAdapter`，业务模块零改动；`trustProxy` 与 `bodyLimit` 是 Fastify 入口最常设的两个选项。
- 微服务、队列、定时任务、WS 网关不经过 HTTP 适配器，天然跨平台——实测在 Fastify 下全部照常。
- 平台专属 API 三件（CORS 通用、静态资源签名变、multipart 换 `@fastify/multipart`）是必须重写的部分。
- 横切逻辑写在 Nest 抽象层（Guard/Interceptor）的代码跨平台；写在适配器 API 上的（Express middleware、Fastify hook）不跨平台——下篇用一次真实的 500 事故证明这句话。

下一篇：一次真实的「Express 限流中间件在 Fastify 下变 500」事故复盘，附 Fastify hook 的正确写法、`return reply` 陷阱，以及日志、校验层面的生产化差异。
