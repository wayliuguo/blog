# Redis 操作

## 调用链

```text
HTTP 请求
   │
   ▼
Controller（路由 + 参数白名单）
   │
   ▼
Service（业务语义：下单、缓存失效）
   │
   ▼
RedisService（唯一摸 Redis 的层：前缀 / JSON / TTL / 锁 / 限流）
   │
   ▼
ioredis 单例（RedisModule 全局提供，keyPrefix=demo:）
   │
   ▼
Redis（数据来自《Redis 基础》篇首 npm run init）
```

## 运行

```bash
cd node/Redis/code/Redis 操作
cp .env.example .env
npm install
npm run dev         # http://localhost:3002
```

商品库用内存 Map 当「数据库」替身，让例子只聚焦 Redis；换成真实 MySQL 时只需替换 `products.service.ts`。

验证连通性：

```bash
curl http://127.0.0.1:3002/health
# → {"status":"ok","redis":"PONG"}
```

## 模块与连接生命周期

`RedisModule` 用动态模块创建 ioredis 客户端并全局导出，`@nestjs/config` 负责读 `.env`。连接参数集中在一处，业务层不再到处 `new Redis()`。

摘自 `./code/Redis 操作/src/redis/redis.module.ts`（运行：`npm run dev`）

```typescript
{
    provide: REDIS_CLIENT,
    inject: [ConfigService],
    useFactory: (config: ConfigService): Redis => {
        const options: RedisOptions = {
            host: config.get<string>('REDIS_HOST') || '127.0.0.1',
            port: Number(config.get('REDIS_PORT')) || 6379,
            db: Number(config.get('REDIS_DB')) || 0,
            keyPrefix: config.get<string>('REDIS_KEY_PREFIX') || 'demo:',
            retryStrategy: times => Math.min(times * 200, 2000)
        }
        const password = config.get<string>('REDIS_PASSWORD')
        if (password) options.password = password

        const client = new Redis(options)
        client.on('connect', () => console.log('[redis] 已连接'))
        client.on('error', err => console.error('[redis] 连接出错：', err.message))
        return client
    }
},
```

三个要点：

- **单例复用**：一个进程一个客户端，ioredis 内部自带连接池与命令队列
- **必须监听 error**：不监听时连接错误会以未捕获异常打崩进程
- **keyPrefix 统一前缀**：`demo:` 让操作篇和基础篇共用同一套 init 数据，清理也有规律

进程退出时由 `RedisService` 的生命周期钩子优雅断开：

摘自 `./code/Redis 操作/src/redis/redis.service.ts`（运行：`npm run dev`）

```typescript
onApplicationShutdown(): void {
    this.redis.quit().catch(() => undefined)
}
```

main.ts 里调用 `app.enableShutdownHooks()` 让 SIGTERM 也能走到这个钩子。

## RedisService 封装

序列化、TTL、锁、限流都收在一层，Controller / Service 只调用有业务语义的方法。

摘自 `./code/Redis 操作/src/redis/redis.service.ts`（运行：`npm run dev`）

```typescript
async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key)
    return raw === null ? null : (JSON.parse(raw) as T)
}

async set<T>(key: string, value: T, ttl = 60): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), 'EX', ttl)
}

async del(key: string): Promise<void> {
    await this.redis.del(key)
}
```

`getOrLoad` 把 Cache Aside 的读路径固化下来：业务层传 loader，不用自己写「查缓存 → 回源 → 回写」三步。

摘自 `./code/Redis 操作/src/redis/redis.service.ts`（运行：`npm run dev`）

```typescript
async getOrLoad<T>(key: string, ttl: number, loader: () => Promise<T | null>): Promise<CacheResult<T>> {
    const cached = await this.get<T>(key)
    if (cached !== null) return { data: cached, hit: true }
    const data = await loader()
    if (data !== null) await this.set(key, data, ttl)
    return { data, hit: false }
}
```

锁的加锁与释放都在这层：value 用随机 token，释放走 Lua 比对，避免误删别人的锁。

摘自 `./code/Redis 操作/src/redis/redis.service.ts`（运行：`npm run dev`）

```typescript
async lock(key: string, ttl = 10): Promise<string | null> {
    const token = randomUUID()
    const ok = await this.redis.set(`lock:${key}`, token, 'EX', ttl, 'NX')
    return ok === 'OK' ? token : null
}

// 解锁：Lua 比对 token，防止业务超时后删掉别人的锁
async unlock(key: string, token: string): Promise<boolean> {
    const released = await this.redis.eval(releaseScript, 1, `lock:${key}`, token)
    return Number(released) === 1
}
```

## Cache Aside 路由

`GET /products/:id` 直接用 `getOrLoad`，返回值里的 `cache` 字段能直观看到命中与否；`PATCH` 先改「库」再删缓存。

摘自 `./code/Redis 操作/src/products/products.controller.ts`（运行：`npm run dev`）

```typescript
@Get(':id')
async get(@Param('id') id: string) {
    const result = await this.redis.getOrLoad<Product>(
        `product:${id}`,
        60,
        () => this.products.findById(Number(id))
    )
    return {
        cache: result.hit ? 'hit' : 'miss',
        data: result.data
    }
}
```

摘自 `./code/Redis 操作/src/products/products.controller.ts`（运行：`npm run dev`）

```typescript
@Patch(':id')
async patch(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    // 白名单：不让请求体直接覆盖 Service 内部字段
    const patch: Partial<Product> = {}
    if (typeof body.name === 'string') patch.name = body.name
    if (typeof body.price === 'number') patch.price = body.price
    if (typeof body.stock === 'number') patch.stock = body.stock

    const updated = await this.products.update(Number(id), patch)
    if (!updated) throw new NotFoundException('商品不存在')

    // 写路径：先写库，再删缓存；下次 GET 会以库里的新值重建缓存
    await this.redis.del(`product:${id}`)
    return { message: '已写库并删除缓存', data: updated }
}
```

验证：

```bash
# 依次执行：init 数据命中 → 写库删缓存 → 回源重建 → 再次命中
curl http://127.0.0.1:3002/products/2
curl -X PATCH http://127.0.0.1:3002/products/1 -H "Content-Type: application/json" -d '{"price":219}'
curl http://127.0.0.1:3002/products/1
curl http://127.0.0.1:3002/products/1
# → 200，依次返回 hit / 删缓存 / miss / hit
```

实测输出：

```text
=== GET /products/2（init 数据，应 hit）===
{"cache":"hit","data":{"id":2,"name":"机械键盘","price":399,"stock":10}}  HTTP 200

=== PATCH /products/1 price=219 ===
{"message":"已写库并删除缓存","data":{"id":1,"name":"无线蓝牙耳机","price":219,"stock":20}}  HTTP 200

=== GET /products/1（第一次，miss）===
{"cache":"miss","data":{"id":1,"name":"无线蓝牙耳机","price":219,"stock":20}}  HTTP 200

=== GET /products/1（第二次，hit）===
{"cache":"hit","data":{"id":1,"name":"无线蓝牙耳机","price":219,"stock":20}}  HTTP 200
```

`demo:product:2` 就是基础篇 `npm run init` 写进去的 key，所以第一次访问就是 hit；`product:1` 被 PATCH 删掉后，下一次 GET 才回源重建。

## 分布式锁路由

`POST /orders` 把「幂等检查 + 互斥锁 + 库存扣减 + 缓存失效」串成一条业务链。`holdMs` 是演示参数，用来让第一个请求多持锁一会儿，方便并发 curl 看到冲突。

摘自 `./code/Redis 操作/src/orders/orders.service.ts`（运行：`npm run dev`）

```typescript
async create(input: CreateOrderInput): Promise<Order> {
    if (!input.orderId || !input.productId || !input.quantity) {
        throw new BadRequestException('orderId / productId / quantity 必填')
    }

    // 幂等：同一个 orderId 已经创建过就直接拒绝，不再走锁
    const existing = await this.redis.get<Order>(`order:${input.orderId}`)
    if (existing) throw new ConflictException('订单已存在（幂等拦截）')

    // 互斥：并发的同一订单只有一个请求能进入业务
    const token = await this.redis.lock(`order:${input.orderId}`, 10)
    if (!token) throw new ConflictException('同一订单正在处理，请勿重复提交')

    try {
        if (input.holdMs) await delay(Number(input.holdMs))
        const product = await this.products.findById(Number(input.productId))
        if (!product) throw new NotFoundException('商品不存在')
        if (product.stock < Number(input.quantity)) throw new ConflictException('库存不足')

        await this.products.update(product.id, { stock: product.stock - Number(input.quantity) })
        // 库存变了，商品缓存也要失效，否则下次 GET 拿到旧库存
        await this.redis.del(`product:${product.id}`)

        const order: Order = {
            id: input.orderId,
            productId: product.id,
            quantity: Number(input.quantity),
            total: product.price * Number(input.quantity),
            createdAt: new Date().toISOString()
        }
        await this.redis.set(`order:${input.orderId}`, order, 300)
        return order
    } finally {
        await this.redis.unlock(`order:${input.orderId}`, token)
    }
}
```

finally 保证业务抛异常也不会留下死锁。

验证：

```bash
# 正常下单：201；重复 orderId：409 幂等拦截
curl -X POST http://127.0.0.1:3002/orders -H "Content-Type: application/json" \
  -d '{"orderId":"demo-1001","productId":1,"quantity":2,"holdMs":300}'
curl -X POST http://127.0.0.1:3002/orders -H "Content-Type: application/json" \
  -d '{"orderId":"demo-1001","productId":1,"quantity":2}'

# 并发同一订单：两条同时发，一个 201、一个 409（锁冲突）
for i in 1 2; do
  curl -X POST http://127.0.0.1:3002/orders -H "Content-Type: application/json" \
    -d '{"orderId":"demo-2002","productId":1,"quantity":1,"holdMs":800}' &
done; wait
```

实测输出：

```text
=== POST /orders 正常下单（holdMs=300）===
{"id":"demo-1001","productId":1,"quantity":2,"total":438,"createdAt":"2026-12-01T09:03:06.415Z"}  HTTP 201

=== 重复 orderId=demo-1001（幂等）===
{"message":"订单已存在（幂等拦截）","error":"Conflict","statusCode":409}  HTTP 409

=== 并发同一订单（demo-2002）===
请求 A: {"id":"demo-2002","productId":1,"quantity":1,"total":219,...}  HTTP 201
请求 B: {"message":"同一订单正在处理，请勿重复提交","error":"Conflict","statusCode":409}  HTTP 409

=== 下单后读商品库存（缓存已失效）===
{"cache":"miss","data":{"id":1,"name":"无线蓝牙耳机","price":219,"stock":17}}
```

两个 409 含义不同：并发时是「锁被别人持有」，串行重复是「订单已经落库」。业务上都要转成用户能理解的提示，而不是让数据库抛唯一键冲突。

## ZSet 限流 Guard

把滑动窗口写成 Nest Guard，任何路由加 `@UseGuards(RateLimitGuard)` 就能复用。

摘自 `./code/Redis 操作/src/common/rate-limit.guard.ts`（运行：`npm run dev`）

```typescript
async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest()
    const ip = request.ip || request.socket?.remoteAddress || 'unknown'
    // 演示用：同一 IP 10 秒内最多 3 次
    const allowed = await this.redis.slidingWindow(`rate:${ip}`, 3, 10)
    if (!allowed) {
        throw new HttpException('请求过于频繁，请稍后再试', 429)
    }
    return true
}
```

窗口逻辑在 `RedisService` 里，用 ZSet 的 score 存请求时间戳，先裁掉窗口外的旧记录再计数。

摘自 `./code/Redis 操作/src/redis/redis.service.ts`（运行：`npm run dev`）

```typescript
async slidingWindow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const now = Date.now()
    const zkey = `limit:${key}`
    const member = `${now}-${randomUUID()}`
    await this.redis.zadd(zkey, now, member)
    await this.redis.zremrangebyscore(zkey, 0, now - windowSeconds * 1000)
    await this.redis.expire(zkey, windowSeconds)
    if ((await this.redis.zcard(zkey)) <= limit) return true
    await this.redis.zrem(zkey, member)
    return false
}
```

验证：

```bash
# 10 秒内连发 4 次：前 3 次 200，第 4 次 429
for i in 1 2 3 4; do curl http://127.0.0.1:3002/rate-limit-demo; done
```

实测输出：

```text
=== 第 1 次 /rate-limit-demo ===
{"message":"限流通过（10s 内最多 3 次）"}  HTTP 200
=== 第 2 次 /rate-limit-demo ===
{"message":"限流通过（10s 内最多 3 次）"}  HTTP 200
=== 第 3 次 /rate-limit-demo ===
{"message":"限流通过（10s 内最多 3 次）"}  HTTP 200
=== 第 4 次 /rate-limit-demo ===
{"statusCode":429,"message":"请求过于频繁，请稍后再试"}  HTTP 429
```

生产环境可以直接换 `@nestjs/throttler`；这里手写一个 Guard 是为了看清「计数在 Redis、控制在外层」的结构。

## 路由清单

| 路由 | 能力 | 关键观察点 |
|:---|:---|:---|
| `GET /health` | Redis 连通性 | `{"status":"ok","redis":"PONG"}` |
| `GET /products/:id` | Cache Aside 读 | `cache` 字段在 miss / hit 间切换 |
| `PATCH /products/:id` | 写库后删缓存 | 下一次 GET 拿到新值 |
| `POST /orders` | 幂等 + 锁 + 库存扣减 | 201 / 409（锁冲突、订单已存在） |
| `GET /rate-limit-demo` | ZSet 滑动窗口 | 第 4 次 429 |
