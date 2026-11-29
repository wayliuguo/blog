# Koa 基础

## Koa 是什么

Koa 是 Express 的继任者，核心设计理念：

- 原生支持 `async/await`
- 更轻量（不内置路由、模板引擎等）
- 中间件采用洋葱模型

### Hello World

> 摘自 `./code/Koa 基础/src/hello.js`（运行：`npm run hello`）

```javascript
const Koa = require('koa')
const app = new Koa()

app.use(async ctx => {
    ctx.body = 'Hello World'
})

app.listen(3000, () => {
    console.log('Koa server running at http://localhost:3000')
})
```

实测输出（`npm run hello`）：

```
Koa server running at http://localhost:3000

=== Koa 基础 · hello ===
  GET  /
       状态码 200
       content-type: text/plain; charset=utf-8
       body: Hello World
```

对比 Express 的 Hello World 有个显眼差异：同样是 `res.send()/ctx.body` 传字符串，Express 给的是 `text/html; charset=utf-8`，Koa 给的是 `text/plain; charset=utf-8`——响应类型由框架自己推断，不写就按默认来。

## async/await 原生支持

Koa 的中间件都是 async 函数，可以使用 await 处理异步操作（配套脚本里用一个返回 Promise 的假数据库顶替真实连接，这样脚本能独立跑起来）：

> 摘自 `./code/Koa 基础/src/async.js`（运行：`npm run async`）

```javascript
app.use(async ctx => {
    const data = await database.query('SELECT * FROM users')
    ctx.body = data
})
```

实测输出（`npm run async`）：

```
Koa 基础 · async 运行在 http://localhost:3000

=== Koa 基础 · async ===
  查到 SQL：SELECT * FROM users
  GET  /users
       状态码 200
       content-type: application/json; charset=utf-8
       body: [{"id":1,"name":"张三"},{"id":2,"name":"李四"}]
```

`await` 拿到的数组直接赋给 `ctx.body` 就完事了：对象/数组会被自动序列化成 JSON，不用手写 `JSON.stringify`。

## 洋葱模型

Koa 中间件的执行顺序像洋葱一样，**请求进入时从外到内，响应返回时从内到外**。

> 摘自 `./code/Koa 基础/src/onion.js`（运行：`npm run onion`）

```javascript
app.use(async (ctx, next) => {
    console.log('中间件 1 - 进入')
    await next()
    console.log('中间件 1 - 返回')
})

app.use(async (ctx, next) => {
    console.log('中间件 2 - 进入')
    await next()
    console.log('中间件 2 - 返回')
})

app.use(async ctx => {
    console.log('处理请求')
    ctx.body = 'Hello'
})
```

实测输出（`npm run onion`，前五行是服务端日志，即访问一次 `/` 的真实执行顺序）：

```
Koa 基础 · onion 运行在 http://localhost:3000

=== Koa 基础 · onion ===
中间件 1 - 进入
中间件 2 - 进入
处理请求
中间件 2 - 返回
中间件 1 - 返回
  GET  /
       状态码 200
       content-type: text/plain; charset=utf-8
       body: Hello
```

### 洋葱模型 vs Express 线性模型

```
Express: 中间件A → 中间件B → 处理请求
Koa: 中间件A进入 → 中间件B进入 → 处理请求 → 中间件B返回 → 中间件A返回
```

Koa 的洋葱模型最大的优势是：**可以在请求处理前后都执行逻辑**，非常适合做请求耗时统计、事务管理等。

## Koa 与 Express 的对比

| 维度 | Express | Koa |
|------|---------|-----|
| 中间件模型 | 线性 | 洋葱模型 |
| 异步支持 | 回调 | async/await |
| 体积 | 较大（内置路由等） | 极小（需自行组合） |
| 路由 | 内置 | 需 koa-router |
| 请求体解析 | 内置 | 需 koa-body |
| 静态文件 | 内置 | 需 koa-static |
| 社区生态 | 丰富 | 较少 |

### 使用 Koa 需要额外安装的中间件

> 摘自 `./code/Koa 基础/src/stack.js`（运行：`npm run stack`）

```javascript
const Koa = require('koa')
const Router = require('@koa/router')
const { koaBody } = require('koa-body')
const static = require('koa-static')

const app = new Koa()
const router = new Router()

app.use(koaBody())
app.use(static('public'))

router.get('/users', ctx => {
    ctx.body = { users: [] }
})
// …
app.use(router.routes())
app.listen(3000, () => {
    console.log('Koa 基础 · stack 运行在 http://localhost:3000')
})
```

实测输出（`npm run stack`，脚本往 `/users` 打了一次 GET、POST 了一次 JSON，又取了静态文件 `public/hello.txt`）：

```
Koa 基础 · stack 运行在 http://localhost:3000

=== Koa 基础 · stack ===
  GET  /users
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"users":[]}
  POST /users
       状态码 201
       content-type: application/json; charset=utf-8
       body: {"created":{"name":"well"}}
  GET  /hello.txt
       状态码 200
       content-type: text/plain; charset=utf-8
       body: 这是 koa-static('public') 提供的静态文件。\n
```

有 `koa-body` 在，`ctx.request.body` 才是解析好的对象（`{"created":{"name":"well"}}` 里的 `name` 来自 POST 的 JSON）；有 `koa-static` 在，`public/` 下的文件才直接可访问。这两件事 Express 是内置的，Koa 全都得自己装。

`koa-body` 从 v7 起改成了具名导出，CommonJS 里要写 `const { koaBody } = require('koa-body')`（老教程里的 `const koaBody = require('koa-body')` 在 v8 会报 `koaBody is not a function`）。

## 操作 MySQL：mysql2 与洋葱事务

数据库驱动与框架无关——Koa 里用的同样是 `mysql2`，连接池、预处理、防注入与「Express 基础」讲的一字不差，这里不重复，只讲 Koa 才有的差异点：**洋葱模型让"事务包裹"变成一个中间件**。

### 事务中间件：进内层开事务，出内层提交

> 摘自 `./code/Koa 基础/src/mysql.js`（运行：`npm run mysql`，需要本机 3306 有 MySQL）

```javascript
const app = new Koa()
app.use(require('koa-body').koaBody())   // 解析 JSON 请求体（Koa 不内置，Express 的 express.json 对应物）

// 洋葱模型的本领：一个中间件包住所有路由——进内层之前开事务，出内层之后提交/回滚
// Express 要做到同样的事，得把 next 手工包进 Promise，Koa 天然支持
app.use(async (ctx, next) => {
    if (ctx.method !== 'POST' || !ctx.path.startsWith('/transfer')) return next()   // 非转账不进事务
    const conn = await pool.getConnection()
    try {
        await conn.beginTransaction()
        ctx.state.tx = conn                    // 把事务连接递给内层
        await next()
        await conn.commit()
        console.log(`[tx] ${ctx.path} 提交`)
    } catch (err) {
        await conn.rollback()
        console.log(`[tx] ${ctx.path} 回滚: ${err.message}`)
        ctx.status = 409
        ctx.body = { code: 'CONFLICT', message: err.message }
    } finally {
        conn.release()
    }
})

// 业务路由只管拿 ctx.state.tx 执行 SQL，事务的生命周期由外层统一掌控
app.use(async ctx => {
    if (ctx.path === '/transfer' && ctx.method === 'POST') {
        const { from, to, amount } = ctx.request.body
        const conn = ctx.state.tx
        const [r1] = await conn.execute('UPDATE koa_users SET balance = balance - ? WHERE name = ?', [amount, from])
        if (r1.affectedRows === 0) throw new Error(`付款方 ${from} 不存在`)
        const [r2] = await conn.execute('UPDATE koa_users SET balance = balance + ? WHERE name = ?', [amount, to])
        if (r2.affectedRows === 0) throw new Error(`收款方 ${to} 不存在`)   // 不检查的话这笔钱就凭空蒸发了
        ctx.body = { ok: true, from, to, amount }
    } else if (ctx.path === '/users') {
        const [rows] = await pool.query('SELECT name, balance FROM koa_users ORDER BY id')
        ctx.body = rows
    } else {
        ctx.status = 404
    }
})
```

实测输出（`npm run mysql`，先打一笔合法转账，再打一笔收款方不存在的转账）：

```
[tx] /transfer 提交
  POST /transfer → 200 {"ok":true,"from":"alice","to":"bob","amount":30}
[tx] /transfer 回滚: 收款方 carol 不存在
  POST /transfer → 409 {"code":"CONFLICT","message":"收款方 carol 不存在"}
最终余额: ["alice=70.00","bob=80.00"]
```

看第二笔：alice 已扣 30、carol 不存在抛错 → **整个事务回滚，alice 的 30 分毫未动**。这就是「MySQL 基础」事务篇说的原子性，只不过在这里事务的生命周期被洋葱外层统一接管：业务代码只写 SQL、只管抛错，`begin/commit/rollback/release` 全在中间件里。**业务路由里不再出现事务样板代码**——这是 Koa 洋葱模型对 Express 线性模型的实打实优势。

`ctx.state` 是 Koa 官方留给中间件向下游传递请求级数据的命名空间（Express 里对应 `res.locals`），事务连接挂在这里而不是某个全局变量，因为连接是请求级的。

### affectedRows 校验不是可有可无

脚本第一版漏了 `r2.affectedRows` 的校验，实测时"转账给 carol"竟返回 200、最终余额里 alice 少了 60——**扣款成功、入账进了不存在的行，30 元凭空蒸发且没有报错**。UPDATE 影响行数为 0 不抛异常，只有业务层主动检查才会暴露。这个 bug 就发生在写这篇文档的实跑中，留着当反面教材。

## 操作 Redis：ioredis 中间件化

Koa 用 Redis 的正确姿势也是**中间件化**：缓存与限流各是一个洋葱层。

### 缓存中间件：命中短路，未命中回填

> 摘自 `./code/Koa 基础/src/redis.js`（运行：`npm run redis`，需要本机 6379 有 Redis，密码 redis123）

```javascript
const redis = new Redis({ host: '127.0.0.1', port: 6379, password: 'redis123' })

// ① 缓存中间件：进内层前查缓存（命中直接短路返回），内层算完在"返回侧"回填
// 洋葱模型让"读缓存 → 业务 → 回填"收在同一个中间件里，Express 的线性模型要拆两处
function cache(prefix, ttlSec = 60) {
    return async (ctx, next) => {
        const key = `${prefix}:${ctx.path}`
        const hit = await redis.get(key)
        if (hit) {
            ctx.set('X-Cache', 'hit')
            ctx.body = JSON.parse(hit)
            return
        }
        await next()
        if (ctx.status === 200 && ctx.body) {
            await redis.set(key, JSON.stringify(ctx.body), 'EX', ttlSec)
            ctx.set('X-Cache', 'miss')
        }
    }
}
```

### 限流中间件：INCR + 窗口号进 key

```javascript
// ② 限流中间件：INCR 计数 + 窗口号进 key
function rateLimit({ windowSec = 10, max = 3 } = {}) {
    return async (ctx, next) => {
        const windowNo = Math.floor(Date.now() / (windowSec * 1000))
        const key = `koa-rate:${ctx.ip}:${windowNo}`
        const count = await redis.incr(key)
        if (count === 1) await redis.expire(key, windowSec)
        if (count > max) {
            ctx.status = 429
            ctx.body = { code: 'TOO_MANY_REQUESTS', message: `窗口内第 ${count} 次，上限 ${max} 次` }
            return
        }
        ctx.set('X-RateLimit-Remaining', String(Math.max(0, max - count)))
        await next()
    }
}

// 挂载顺序：先限流再缓存——被限流打掉的请求不应该消耗缓存回源
app.use(rateLimit({ windowSec: 10, max: 3 }))
app.use(cache('koa-demo'))
```

实测输出（`npm run redis`，前两次 miss→hit 走缓存，第 4 次起被限流拦下）：

```
  GET /article/1 → 200  X-Cache: miss  Remaining: 2  {"id":1,"title":"Koa 洋葱模型"}
  GET /article/1 → 200  X-Cache: hit  Remaining: 1  {"id":1,"title":"Koa 洋葱模型"}
  GET /article/1 → 200  X-Cache: hit  Remaining: 0  {"id":1,"title":"Koa 洋葱模型"}
  GET /article/1 → 429  X-Cache: -  Remaining: -  {"code":"TOO_MANY_REQUESTS","message":"窗口内第 4 次，上限 3 次"}
  GET /article/1 → 429  X-Cache: -  Remaining: -  {"code":"TOO_MANY_REQUESTS","message":"窗口内第 5 次，上限 3 次"}
  GET /article/1 → 429  X-Cache: -  Remaining: -  {"code":"TOO_MANY_REQUESTS","message":"窗口内第 6 次，上限 3 次"}
```

两个值得注意的顺序问题：

1. **限流挂缓存外层**。第 4、5、6 次请求连 X-Cache 头都没有——被限流打掉的请求根本没进缓存层，更不会触发回源。反过来挂的话，攻击者每次 429 之前都先打一次 Redis 缓存查询
2. **限流短路不写 `ctx.body = …` 的缓存**。缓存中间件只在 `ctx.status === 200` 时回填——429 的响应体进缓存就是灾难

## 配套代码

本篇每个代码块都逐字摘自仓库 `node/Koa/code/Koa 基础`（真实 `koa` / `mysql2` / `ioredis`，不是重实现），每个脚本跑完会自己打请求并打印真实结果。同一套电商业务的完整落地见 `code/Koa 电商项目`（项目实践系列）。

| 文件 | 对应小节 | 演示什么 |
| --- | --- | --- |
| `./code/Koa 基础/src/hello.js` | Koa 是什么 · Hello World | 给 `ctx.body` 赋值即完成响应；字符串默认 `Content-Type` 是 `text/plain` |
| `./code/Koa 基础/src/async.js` | async/await 原生支持 | 中间件就是 async 函数，`await` 到数组直接赋 `ctx.body`，自动序列化成 JSON |
| `./code/Koa 基础/src/onion.js` | 洋葱模型 | 三个中间件的真实进出顺序：1 进入 → 2 进入 → 处理请求 → 2 返回 → 1 返回 |
| `./code/Koa 基础/src/stack.js` | 使用 Koa 需要额外安装的中间件 | `@koa/router` 管路由、`koa-body` 解析请求体、`koa-static` 托管静态文件 |
| `./code/Koa 基础/src/mysql.js` | 操作 MySQL：mysql2 与洋葱事务 | 事务包裹中间件：提交 / 回滚的真实输出，affectedRows 不校验的钱会蒸发 |
| `./code/Koa 基础/src/redis.js` | 操作 Redis：ioredis 中间件化 | 缓存中间件 miss→hit、限流中间件第 4 次 429、挂载顺序的影响 |

运行方式（`code/Koa 基础` 目录下先 `npm install`，再按小节执行）：
`npm run hello` / `npm run async` / `npm run onion` / `npm run stack` / `npm run mysql` / `npm run redis`。
HTTP 类脚本监听 3000 端口（`mysql`/`redis` 用随机端口自打请求），跑完会自己退出，所以一次跑一个；`mysql` 需要 3306 有 MySQL（root/root），`redis` 需要 6379 有 Redis（密码 redis123）。

---
