# Express 基础

## Express 站在哪一层

> 摘自 `./code/Express 基础/src/http-baseline.js`（运行：`npm run http`）

```javascript
const http = require('node:http')

const server = http.createServer((req, res) => {
    if (req.url === '/user') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ id: 1, name: 'well' }))
    } else {
        res.statusCode = 404
        res.end('Not Found')
    }
})

server.listen(3000, () => {
    console.log('node:http 版本运行在 http://localhost:3000')
})
```

实测输出（`npm run http`）：

```
node:http 版本运行在 http://localhost:3000

=== Express 基础 · http-baseline（纯 node:http） ===
  GET  /user
       状态码 200
       content-type: application/json
       body: {"id":1,"name":"well"}
  GET  /nope
       状态码 404
       body: Not Found
```

这段代码完全能跑。但写到第三个接口你就会开始烦躁：路由靠 `if/else` 堆、取请求体要自己 `Buffer.concat`、加日志要插在每一处、出错要记得 `try/catch`。

Express 做的事，就是把上面这些重复劳动收敛成约定：

| 你在 `node:http` 里要手写的 | Express 的写法 |
|---|---|
| `if (req.url === ...)` 手写路由分发 | `app.get('/user', handler)` |
| `chunks.push(chunk)` + `Buffer.concat` 读请求体 | `express.json()` 中间件 |
| 每处手写日志 / 鉴权 / 跨域 | `app.use(fn)` 中间件链 |
| 手动 `res.setHeader` + `res.end` | `res.json()` / `res.status()` |
| 手动 404 分支 | 兜底中间件 |

> 心智模型：**Express 不提供新能力，它把原生 `http` 的常用写法标准化了。** 后面 `Express 原理` 会带你把这一层亲手实现一遍 —— 那时你会发现，Express 的核心其实就是一个"中间件数组 + 一次遍历调用"。

---

## Express 是什么

Express 是一个轻量级的 Web 框架，核心功能：

- 路由（Routing）：根据 URL 和方法分发请求
- 中间件（Middleware）：请求处理流水线
- 静态文件服务
- 模板引擎集成

### Hello World

> 摘自 `./code/Express 基础/src/hello.js`（运行：`npm run hello`）

```javascript
const express = require('express')
const app = express()

app.get('/', (req, res) => {
    res.send('Hello World')
})

app.listen(3000, () => {
    console.log('Server running at http://localhost:3000')
})
```

实测输出（`npm run hello`）：

```
Server running at http://localhost:3000

=== Express 基础 · hello ===
  GET  /
       状态码 200
       content-type: text/html; charset=utf-8
       body: Hello World
```

5 行代码启动一个 HTTP 服务器。`res.send()` 收到字符串时会自动补上 `Content-Type: text/html; charset=utf-8`。

## 路由（Routing）

> 摘自 `./code/Express 基础/src/routing.js`（运行：`npm run routing`）

```javascript
// GET 请求
app.get('/users', (req, res) => {
    res.json({ users: [] })
})

// POST 请求
app.post('/users', (req, res) => {
    res.status(201).json({ id: 1 })
})

// PUT 请求
app.put('/users/:id', (req, res) => {
    res.json({ updated: true })
})

// DELETE 请求
app.delete('/users/:id', (req, res) => {
    res.json({ deleted: true })
})
```

实测输出（`npm run routing`）：

```
Express 基础 · routing 运行在 http://localhost:3000

=== Express 基础 · routing ===
  GET  /users
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"users":[]}
  POST /users
       状态码 201
       content-type: application/json; charset=utf-8
       body: {"id":1}
  PUT  /users/7
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"updated":true}
  DELETE /users/7
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"deleted":true}
```

同一个路径 `/users` 上挂 `GET` 与 `POST` 互不干扰——先按方法过滤，再比路径。`res.status(201).json(...)` 链式调用把状态码设成 201。

### 路由参数

> 摘自 `./code/Express 基础/src/params.js`（运行：`npm run params`）

```javascript
// URL: /users/123
app.get('/users/:id', (req, res) => {
    console.log(req.params.id) // "123"
    console.log(req.query.page) // 查询参数 ?page=1
    res.json({ id: req.params.id })
})
```

实测输出（`npm run params`，脚本里两行 `console.log` 打在服务端，后五行是请求结果）：

```
Express 基础 · params 运行在 http://localhost:3000

=== Express 基础 · params ===
123
1
  GET  /users/123?page=1
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"id":"123"}
```

注意响应体是 `{"id":"123"}` 而不是 `{"id":123}`：`req.params` 里的值**恒为字符串**，`:id` 匹配到的是 `"123"` 而不是数字 123，要当数字用必须先 `Number()` 转换。

## 中间件（Middleware）

中间件是 Express 的核心概念。每个请求会依次经过中间件函数，中间件可以修改请求/响应对象或终止请求。

> 摘自 `./code/Express 基础/src/middleware.js`（运行：`npm run middleware`）

```javascript
// 应用级中间件：每个请求都会执行
app.use((req, res, next) => {
    console.log(`${req.method} ${req.url}`)
    next()  // 调用 next 传递给下一个中间件
})

// 路由级中间件：只对特定路由生效
app.use('/api', (req, res, next) => {
    console.log('API 请求')
    next()
})
```

实测输出（`npm run middleware`，脚本里两个 `console.log` 打在服务端，交替出现的请求结果在后面）：

```
Express 基础 · middleware 运行在 http://localhost:3000

=== Express 基础 · middleware ===
GET /api/users
API 请求
  GET  /api/users
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"scope":"/api"}
GET /users
  GET  /users
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"scope":"root"}
```

访问 `/users` 那次**只打了一条** `GET /users`：带路径的 `app.use('/api', fn)` 只在 URL 以 `/api` 开头时才执行，这就是路由级中间件与应用级中间件的区别。

### 常用内置中间件

> 摘自 `./code/Express 基础/src/builtin.js`（运行：`npm run builtin`）

```javascript
const express = require('express')
const app = express()

// 解析 JSON 请求体
app.use(express.json())

// 解析 URL 编码的请求体
app.use(express.urlencoded({ extended: true }))

// 提供静态文件服务
app.use(express.static('public'))
```

实测输出（`npm run builtin`，脚本往 `/echo` POST 了 JSON 与表单两种请求体，再取了一次 `public/hello.txt`）：

```
Express 基础 · builtin 运行在 http://localhost:3000

=== Express 基础 · builtin ===
  POST /echo
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"body":{"name":"well"}}
  POST /echo
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"body":{"name":"well","age":"18"}}
  GET  /hello.txt
       状态码 200
       content-type: text/plain; charset=utf-8
       body: 这是 express.static('public') 提供的静态文件。\n
```

`req.body` 不是天生就有的：挂了 `express.json()` 才解析 `application/json`，挂了 `express.urlencoded()` 才解析表单。注意表单那条里 `age` 是字符串 `"18"`——URL 编码没有类型信息，只能还原出字符串；而 `express.json()` 会保留 JSON 里原本的类型。

### 第三方中间件

> 摘自 `./code/Express 基础/src/cors.js`（运行：`npm run cors`）

```javascript
const cors = require('cors')
// …
app.use(cors())  // 允许跨域请求
```

实测输出（`npm run cors`，脚本带上 `Origin` 头请求了一次）：

```
Express 基础 · cors 运行在 http://localhost:3000

=== Express 基础 · cors ===
  GET  /users
       状态码 200
       content-type: application/json; charset=utf-8
       access-control-allow-origin: *
       body: {"users":[]}
```

多出来的 `access-control-allow-origin: *` 就是 `cors()` 加的——没有它，浏览器里的跨域 `fetch` 会被同源策略拦下。

## 错误处理中间件

错误处理中间件有 **4 个参数**，Express 通过参数数量识别它是错误处理中间件：

> 摘自 `./code/Express 基础/src/error.js`（运行：`npm run error`）

```javascript
app.use((err, req, res, next) => {
    console.error(err.stack)
    res.status(500).json({
        message: '服务器内部错误',
        error: process.env.NODE_ENV === 'development' ? err.message : undefined
    })
})
```

实测输出（`npm run error`，脚本先打正常路由 `/ok`，再打一个 `next(new Error(...))` 的 `/boom`）：

```
Express 基础 · error 运行在 http://localhost:3000

=== Express 基础 · error ===
  GET  /ok
       状态码 200
       content-type: application/json; charset=utf-8
       body: {"ok":true}
  GET  /boom
       状态码 500
       content-type: application/json; charset=utf-8
       body: {"message":"服务器内部错误"}
```

`err.stack` 那一行走 stderr 打出了栈帧（下面路径是本机的，读者机器上会不同）：

```
Error: 故意炸一个
    at E:\working\blog\node\Express\code\Express 基础\src\error.js:16:10
    at Layer.handleRequest (E:\working\blog\node\Express\code\Express 基础\node_modules\router\lib\layer.js:152:17)
    at next (E:\working\blog\node\Express\code\Express 基础\node_modules\router\lib\route.js:157:13)
    at Route.dispatch (E:\working\blog\node\Express\code\Express 基础\node_modules\router\lib\route.js:117:3)
    at handle (E:\working\blog\node\Express\code\Express 基础\node_modules\router\index.js:435:11)
    at Layer.handleRequest (E:\working\blog\node\Express\code\Express 基础\node_modules\router\lib\layer.js:152:17)
    at E:\working\blog\node\Express\code\Express 基础\node_modules\router\index.js:295:15
    at processParams (E:\working\blog\node\Express\code\Express 基础\node_modules\router\index.js:582:12)
    at next (E:\working\blog\node\Express\code\Express 基础\node_modules\router\index.js:291:5)
    at Function.handle (E:\working\blog\node\Express\code\Express 基础\node_modules\router\index.js:186:3)
```

响应体里只有 `message`、没有 `error` 字段：本机没设 `NODE_ENV=development`，三元的另一支是 `undefined`，而 `JSON.stringify` 会把值为 `undefined` 的键直接丢掉——这正好是"开发环境才回显错误详情"的开关。

## 操作 MySQL：mysql2

Express 本身不碰数据库——数据库能力全部来自驱动。Node 生态里 MySQL 的标配驱动是 `mysql2`（API 兼容老牌 `mysql`，但更快、原生支持 Promise 与预处理）。这一节讲清生产里天天用的三件事：**连接池、预处理防注入、事务**。

### 连接池

> 摘自 `./code/Express 基础/src/mysql.js`（运行：`npm run mysql`，需要本机 3306 有 MySQL）

```javascript
const mysql = require('mysql2/promise')

const pool = mysql.createPool({
    host: '127.0.0.1',
    user: 'root',
    password: 'root',
    database: 'mysql_demo',
    waitForConnections: true,
    connectionLimit: 5,
})

const [rows] = await pool.query(
    'INSERT INTO pool_users (name, balance) VALUES (?, ?), (?, ?)',
    ['alice', 100, 'bob', 50]
)
console.log(`INSERT affectedRows = ${rows.affectedRows}`)

const [users] = await pool.query('SELECT id, name, balance FROM pool_users')
console.log('SELECT:', JSON.stringify(users))
```

实测输出：

```
INSERT affectedRows = 2
SELECT: [{"id":1,"name":"alice","balance":"100.00"},{"id":2,"name":"bob","balance":"50.00"}]
```

两个细节值得注意：

- **为什么用池**：建立一条 TCP + 认证 + 会话的连接是毫秒级开销，高并发下每请求新建连接会把 MySQL 连接数打爆。`connectionLimit: 5` 意思是池里最多 5 条连接，第 6 个并发请求在队列里等（`waitForConnections: true`）——这正是"池"的语义。
- **`balance` 回来是字符串 `"100.00"`**：mysql2 默认把 `DECIMAL` 以字符串返回，因为 JS 的 `Number` 对二进制浮点的表示会丢精度，`100.00` 这种金额字段宁可让你自己用 `Decimal.js` 之类处理，也不悄悄丢精度。

### 预处理防注入

> 摘自 `./code/Express 基础/src/mysql.js`

```javascript
// 预处理（execute）：参数只当数据，SQL 结构永远来自代码
const evil = "' OR '1'='1"
const [safe] = await pool.execute('SELECT * FROM pool_users WHERE name = ?', [evil])
console.log(`execute 防注入: evil=${JSON.stringify(evil)} → 命中 ${safe.length} 行`)
```

实测输出：

```
execute 防注入: evil="' OR '1'='1" → 命中 0 行
```

`execute` 走的是真正的服务端预处理：SQL 结构和参数分开传输，`' OR '1'='1` 整串被当成**一个要匹配的姓名字面量**去比对，自然 0 行。而 `pool.query` 在传参时是做客户端转义拼接——转义能挡住绝大多数注入，但历史上多次被绕过。**生产代码里带参数的查询一律用 `execute`（或 `query` 传参 + 确认驱动版本），绝不拼字符串。**

### 事务

> 摘自 `./code/Express 基础/src/mysql.js`

```javascript
// 事务：转账一半成功一半失败，必须整体回滚
const conn = await pool.getConnection()
try {
    await conn.beginTransaction()
    await conn.execute('UPDATE pool_users SET balance = balance - 30 WHERE name = ?', ['alice'])
    await conn.execute('UPDATE pool_users SET balance = balance + 30 WHERE name = ?', ['bob'])
    // 模拟业务失败：给不存在的账户加钱不会报错，这里手动抛出
    throw new Error('风控拦截：账户异常，整笔回滚')
} catch (err) {
    await conn.rollback()
    console.log(`事务回滚: ${err.message}`)
} finally {
    conn.release()
}
```

实测输出（回滚失败事务，再跑一遍成功提交的）：

```
事务回滚: 风控拦截：账户异常，整笔回滚
回滚后: ["alice=100.00","bob=50.00"]
事务提交成功
提交后: ["alice=70.00","bob=80.00"]
```

事务的三个动作缺一不可：`pool.getConnection()` 从池里**独占**一条连接（事务的所有语句必须走同一连接，混用池连接等于没开事务）→ `beginTransaction()` → 最后 `commit()` 或 `rollback()`，无论哪条路都 `release()` 把连接还回池。回滚那次 alice/bob 的余额分毫未动，提交那次才是真实的 -30/+30。

> 项目实践里「订单 + 库存扣减」就是这套写法的完全体，见 `./项目实践 04 订单、库存与支付`。

## 操作 Redis：ioredis

Redis 的标配驱动是 `ioredis`（`node-redis` 也可以，但 ioredis 的 API 更顺手、对集群/哨兵支持更全）。这一节同样讲三件事：**连接、缓存读写（TTL）、接口限流**。

### 连接与缓存读写

> 摘自 `./code/Express 基础/src/redis.js`（运行：`npm run redis`，需要本机 6379 有 Redis）

```javascript
const Redis = require('ioredis')

const redis = new Redis({
    host: '127.0.0.1',
    port: 6379,
    password: 'redis123',
})

// SET 带 EX 秒级过期，TTL 查剩余存活时间
await redis.set('cache:article:1', JSON.stringify({ id: 1, title: 'Express 入门' }), 'EX', 60)
const hit = await redis.get('cache:article:1')
const ttl = await redis.ttl('cache:article:1')
console.log(`缓存命中: ${hit}`)
console.log(`剩余存活: ${ttl}s`)

await redis.set('cache:expired', 'x', 'EX', 1)
await new Promise(r => setTimeout(r, 1100))
const miss = await redis.get('cache:expired')
console.log(`过期后读取: ${JSON.stringify(miss)}（null = 未命中，回源数据库）`)
```

实测输出：

```
缓存命中: {"id":1,"title":"Express 入门"}
剩余存活: 60s
过期后读取: null（null = 未命中，回源数据库）
```

两点：Redis 的 value 是字符串，对象进出都要过一遍 `JSON.stringify / parse`；**给缓存设过期时间是习惯而非选项**——没有 TTL 的缓存键会把 Redis 慢慢撑爆（除非你明确要的是持久存储，那为什么不用数据库？）。

### Cache Aside：缓存的标准读写姿势

> 摘自 `./code/Express 基础/src/redis.js`

```javascript
const fakeDB = new Map([['article:2', { id: 2, title: 'Koa 入门' }]])
async function getArticle(id) {
    const key = `cache:article:${id}`
    const cached = await redis.get(key)
    if (cached) return { source: 'redis', data: JSON.parse(cached) }
    const data = fakeDB.get(`article:${id}`)
    if (!data) return null
    await redis.set(key, JSON.stringify(data), 'EX', 60)   // 回填缓存
    return { source: 'db', data }
}
const first = await getArticle(2)
const second = await getArticle(2)
```

实测输出：

```
第一次读: source=db data={"id":2,"title":"Koa 入门"}
第二次读: source=redis data={"id":2,"title":"Koa 入门"}（命中回填的缓存）
```

这就是 **Cache Aside（旁路缓存）**：读请求先打缓存，命中直接返回；未命中查数据库并回填。第一次 `source=db`、第二次 `source=redis`，数据库从此只承担首次与过期后的读取。三大经典问题（穿透/击穿/雪崩）与写入路径的正确姿势在《Redis 基础》里展开，这里先把"读"的模式立住。

### 接口限流：INCR + EXPIRE 固定窗口

> 摘自 `./code/Express 基础/src/redis.js`

```javascript
async function rateLimit(ip) {
    const key = `rate:${ip}`
    const count = await redis.incr(key)
    if (count === 1) await redis.expire(key, 10)   // 只在第一个请求时设窗口
    return { allowed: count <= 5, count }
}
```

实测输出（阈值 5 次 / 10s，连打 7 次）：

```
限流模拟（阈值 5 次 / 10s）:
  第 1 次请求 → 放行（窗口内第 1 次）
  第 2 次请求 → 放行（窗口内第 2 次）
  第 3 次请求 → 放行（窗口内第 3 次）
  第 4 次请求 → 放行（窗口内第 4 次）
  第 5 次请求 → 放行（窗口内第 5 次）
  第 6 次请求 → 拒绝(429)（窗口内第 6 次）
  第 7 次请求 → 拒绝(429)（窗口内第 7 次）
```

`INCR` 是原子的——哪怕 1000 个并发同时到达，Redis 串行执行也保证每个拿到不同的计数；`EXPIRE` 只在 `count === 1`（窗口内第一个请求）时设置，避免每次请求都把窗口续期导致永远放不满。这是最简单的固定窗口限流，边界毛刺（窗口切换瞬间可能双倍放行）与滑动窗口等改进在《Redis 基础》限流一节讨论。

### 接到 Express 里

驱动是框架无关的——上面的代码放进任何 Express 路由处理器就能工作：

```javascript
app.get('/articles/:id', async (req, res, next) => {
    try {
        const cached = await redis.get(`cache:article:${req.params.id}`)
        if (cached) return res.json({ source: 'redis', data: JSON.parse(cached) })
        // …查库、回填缓存
    } catch (err) {
        next(err)   // async 处理器抛出的异常交给错误处理中间件
    }
})
```

唯一的坑：**Express 5 之前的 async 处理器抛异常不会被自动接住**，要么 `try/catch` 后 `next(err)`，要么用 `express-async-errors` 这类补丁（Express 5 已修复，async 异常会自动进错误处理链）。项目实践里会统一用封装好的 `asyncHandler` 规避这个问题。

## Express 与 NestJS 的对比

| 维度 | Express | NestJS |
|------|---------|--------|
| 架构 | 无约束，自由发挥 | MVC，有规范 |
| TypeScript | 可选 | 强制 |
| 依赖注入 | 无 | 内置 |
| 模块化 | 无 | @Module |
| 适合场景 | 小型项目、学习 | 中大型项目、企业级 |

## 配套代码

本篇每个代码块都逐字摘自仓库 `node/Express/code/Express 基础`（真实 `express` / `mysql2` / `ioredis`，不是重实现），每个脚本跑完会自己打请求/查库并打印真实结果。完整的工程化落地见 `code/Express 电商项目`（项目实践系列）。

| 文件 | 对应小节 | 演示什么 |
| --- | --- | --- |
| `./code/Express 基础/src/http-baseline.js` | 先接上模块二：Express 站在哪一层 | 模块二那份纯 `node:http` 服务器：路由靠 `if/else`、404 靠分支，作为对照基线 |
| `./code/Express 基础/src/hello.js` | Express 是什么 · Hello World | 五个动作起服务：`express()` → `app.get('/')` → `res.send()` → `app.listen(3000)` |
| `./code/Express 基础/src/routing.js` | 路由（Routing） | `app.get/post/put/delete` 四类路由，实测状态码 200 / 201 / 200 / 200 |
| `./code/Express 基础/src/params.js` | 路由参数 | `req.params.id` 与 `req.query.page` 各拿到什么（响应体里的 `id` 是字符串 `"123"`） |
| `./code/Express 基础/src/middleware.js` | 中间件（Middleware） | 应用级 `app.use(fn)` 每个请求都跑，路由级 `app.use('/api', fn)` 只在 `/api` 前缀下跑 |
| `./code/Express 基础/src/builtin.js` | 常用内置中间件 | `express.json()` / `urlencoded()` / `static('public')` 三种内置中间件 |
| `./code/Express 基础/src/cors.js` | 第三方中间件 | `cors()` 给响应补上 `access-control-allow-origin` |
| `./code/Express 基础/src/error.js` | 错误处理中间件 | 4 参数错误处理中间件接住 `next(err)`，返回 500 且 `error` 字段被 `JSON.stringify` 丢掉 |
| `./code/Express 基础/src/mysql.js` | 操作 MySQL：mysql2 | 连接池借还连接、`execute` 预处理挡住 `' OR '1'='1`、事务回滚后余额分毫未动 |
| `./code/Express 基础/src/redis.js` | 操作 Redis：ioredis | `SET EX` 过期与 TTL、Cache Aside 首次 db 二次 redis、INCR+EXPIRE 固定窗口限流 |

运行方式（`code/Express 基础` 目录下先 `npm install`，再按小节执行）：
`npm run http` / `npm run hello` / `npm run routing` / `npm run params` / `npm run middleware` / `npm run builtin` / `npm run cors` / `npm run error` / `npm run mysql` / `npm run redis`。
HTTP 类脚本监听 3000 端口，跑完会自己退出，所以一次跑一个；`mysql` 需要 3306 有 MySQL（root/root），`redis` 需要 6379 有 Redis（密码 redis123）。

---
