# Fastify 03 迁移坑实录与生产化

前两篇把「值得换」「怎么换」讲完了，本篇讲「换了会炸什么」。全部内容来自配套工程开发过程中**真实发生的事故**：Express 限流中间件在 Fastify 下从 429 变成 500。事故、诊断、修复、验证四段完整呈现，再补上日志与校验的生产化差异。

> 迁移类文章最怕「应该没问题」式的一笔带过。本篇每个结论都对应一次实跑，报错信息逐字来自真实输出。

## 事故：429 变 500

Express 版（3100）的限流：`RoomCreateRateLimitMiddleware` 是一个 Nest 中间件，内部用 `res.status(429).json(...)` 拒绝超限请求——e2e 里 `POST /rooms` 连打 7 次，第 6 次起稳定 429。

把同一份 AppModule 挂到 Fastify（3101）后，同样连打 7 次：

```
Fastify POST x7: [201, 201, 429, 500, 500, 500, 500]
```

服务端日志（逐字来自真实运行）：

```
{"ts":"...","level":"error","ctx":"ExceptionsHandler","msg":"res.status is not a function | TypeError: res.status is not a function"}
```

**诊断**：`NestMiddleware` 在 Fastify 适配器下会执行（这点很多人不知道），但中间件里拿到的 `res` 是 Fastify 的 reply 对象——它只有 `code()/send()`，没有 Express 的 `status()/json()`。于是限流逻辑跑到「拒绝」那一行就抛 TypeError，被 Nest 的异常处理器接住变成 500。

**教训一：直接摸原生 req/res 的代码不跨平台**。`req.ip`、`req.method` 这类通用字段两边一致，`res.status/json` 这类 Express 专属 API 一换平台就炸。而且它不是「静默失效」而是「延迟爆炸」——放行路径看起来一切正常，直到第一个超限请求触发 500。

## 修复：把限流迁到 Guard

Nest 的 Guard 是 HTTP 平台无关的抽象（只操作 ExecutionContext），两个平台行为一致。重写为守卫：

```ts
/**
 * 建房接口限流守卫（第 5 篇）：POST /rooms 按 IP 固定窗口 10 秒 5 次。
 * 用 Nest 的 Guard 抽象而不是 Express 中间件 —— Guard 在 Express / Fastify
 * 两个平台行为完全一致；Express 风格的 res.status()/res.json() 在 Fastify
 * 下不存在（会抛 TypeError 变 500），这是换平台的经典迁移坑（详见 Fastify 篇）。
 */
@Injectable()
export class RoomCreateRateLimitGuard implements CanActivate {
    constructor(private readonly rateLimit: RateLimitService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest()
        if (req.method !== 'POST') return true // 只限流建房，GET 一律放行
        const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown'
        const result = await this.rateLimit.consume(`http-room:${ip}`, 5, 10_000)
        if (!result.allowed) {
            throw new HttpException(`建房间太频繁了，${Math.ceil(result.resetMs / 1000)} 秒后再试`, 429)
        }
        return true
    }
}
```

挂在控制器方法上（顺便把全局中间件注册从 AppModule 里删掉）：

```ts
@Post()
@UseGuards(RoomCreateRateLimitGuard)
async create(@Query('name') name: string, @Query('ownerId') ownerId: string, @Query('temp') temp: string) {
    const meta = await this.rooms.create(name ?? `房间-${Date.now()}`, Number(ownerId ?? 0), temp === '1')
    return meta
}
```

抛 `HttpException(429)` 而不是手工操作 res——异常由框架渲染，响应格式自动跨平台。

修复后重测两个平台：

```
Fastify POST x7: [201, 201, 201, 201, 201, 429, 429]
429 响应体: {"statusCode":429,"message":"建房间太频繁了，4 秒后再试"}
GET /rooms 不受限: 200
error 日志数: 0
```

```
（Express 版全量 e2e，无回归）
========== e2e 结果：17/17 通过，用时 18.0s ==========
```

Fastify 下 5 放行 + 稳定 429 + 人话响应体 + 零 error 日志；Express 版 e2e 全绿无回归。**迁移坑的通用解法是把逻辑上移到 Nest 抽象层**：守卫、管道、拦截器、过滤器全部平台无关，中间件与原生 hook 不是。

## 顺带一提：Fastify hook 的正确写法

如果你确实需要在 Fastify 层做事（如自定义 content-type parser、请求钩子），`onRequest` hook 有一个官方陷阱：**`reply.send()` 之后必须 `return reply`**，否则请求继续向下走。最小验证（同一份 AppModule）：

```ts
const fastify = app.getHttpAdapter().getInstance()
fastify.addHook('onRequest', async (req, reply) => {
    if (req.method === 'POST' && req.url.startsWith('/rooms')) {
        return reply.code(429).send({ blocked: true }) // 必须 return，否则拦不住
    }
})
```

不带 `return` 的版本实测连打 POST：前两次 201、之后 429 不生效；带上后稳定 429。hook 与 Guard 的选型原则：**业务规则（限流、鉴权）用 Guard——它进得了 Nest 的 DI、测试和文档体系；纯适配器层的事（bodyLimit、静态资源、multipart 解析）用 adapter/hook**。

## 生产化差异：日志与校验

**日志**——Fastify 原生用 pino（JSON 输出、性能极好），但 Nest 接管后两边输出格式一致（本工程 AppLogger 结构化 JSON 在两个入口下输出完全相同，协作平台 08 篇的方案天然跨平台）。选型建议：

- 已有 Nest 日志方案 → 不必换 pino，格式统一比单点性能重要；
- 全新 Fastify 项目 → 可以 `FastifyAdapter({ logger: true })` + Nest 日志器做互补：框架级日志（连接、路由注册）走 pino，业务日志走 Nest Logger。

**校验**——`ValidationPipe` 依赖 `class-validator` 装饰器，与平台无关，Fastify 下照常工作（本工程 Fastify 入口原样挂着）。但要注意一个底层差异：Fastify 不自动解析「未声明的 content-type」，`x-www-form-urlencoded` 之外的自定义表单格式要在 adapter 注册 parser——API 只收 JSON 的服务不会踩到，收表单的服务迁移前先过一遍 content-type 清单。

**序列化**——Fastify 支持 JSON Schema 精确序列化（01 篇性能差距的来源之一）。Nest 里通过 `@nestjs/swagger` 的 OpenAPI 定义或 Fastify 原生 `schema` 选项接入；不定义 schema 时退化为 `JSON.stringify`，与 Express 行为一致——所以迁移不会因序列化「悄悄变快/变慢」，想吃到那部分收益才需要显式定义。

## 迁移 checklist

把三部曲收拢成一张可执行的表：

| 检查项 | 动作 | 出处 |
| --- | --- | --- |
| 入口泛型与适配器 | `NestFastifyApplication` + `FastifyAdapter({ trustProxy, bodyLimit })` | 02 篇 |
| 静态资源/文件上传 | `useStaticAssets` 改选项对象；multer → `@fastify/multipart` | 02 篇 |
| **Express 中间件** | 逐个审查：能迁 Nest Guard/Interceptor 的迁，剩下的用 Fastify hook 重写 | 本篇事故 |
| content-type 清单 | 只收 JSON 的服务跳过；收表单的补 parser | 本篇 |
| `trustProxy` | 有反代必须设，否则限流/审计拿到的全是代理 IP | 02 篇 |
| 日志 | Nest Logger 跨平台；可选 pino 互补 | 本篇 |
| 压测验收 | 迁完跑 01 篇的基准脚本对比，确认收益 | 01 篇 |

## 小结

- Express 中间件在 Fastify 下**会执行但 API 炸**：`res.status is not a function`，429 变 500——放行路径无感，超限路径爆炸，最阴险的一类迁移坑。
- 修复不是补 try/catch，而是把逻辑迁到 **Nest Guard**：跨平台、可测试、异常格式由框架统一渲染。
- Fastify hook 中断请求必须 `return reply`；业务规则用 Guard、适配器层事务用 hook，别混。
- 日志与校验（Nest Logger / ValidationPipe）天然跨平台；JSON Schema 序列化的性能收益需要显式定义才拿得到。

至此三部曲收官：01 篇用数据回答「要不要换」（1.97 倍、p99 减半），02 篇回答「换的成本」（入口几行、业务零改动），本篇回答「会炸什么」（middleware 一炸、hook 一坑，都在 checklist 里）。建议搭配 `code/advanced-lab2/src/08-benchmark.ts` 与 `code/collab-server` 的双入口工程动手复现一遍。
