# MongoDB 操作

一次 `GET /orders?user_id=…` 请求的调用链：

```text
HTTP 请求
   │
   ▼
routes/                # 薄层：HTTP 动词/路径 → controller 方法，一行一个映射
   │
   ▼
controller/            # 解析请求参数 → 调 service → 组装响应与状态码，不写业务
   │
   ▼
service/               # 业务规则：存在性判定 → 404、字段白名单、事务编排
   │
   ▼
models/ + Mongoose     # Schema ↔ 文档映射；Model 把操作封装成方法调用
   │
   ▼
MongoDB（mongo_demo 库）  # 《MongoDB 基础》init 的既有数据，syncIndexes 不自动改结构
```

## 连接

`mongoose.connect()` 建的是**进程级单例连接**——和原生驱动的 `MongoClient` 不同，一个应用只有一个，连接参数统一从 config 层读取：

> 摘自 `./code/MongoDB 操作/src/config/env.js`

```js
require('dotenv').config()

module.exports = {
    mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mongo_demo',
    port: Number(process.env.PORT || 3001)
}
```

> 摘自 `./code/MongoDB 操作/src/db.js`

```js
async function connectDb() {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 })
    // Schema 里声明的索引（如 email unique）同步到服务端：
    // 唯一索引是异步建的，不等它就接流量，会有一个"重复数据能写进去"的窗口
    await mongoose.syncIndexes()
}

// readyState：0 断开 / 1 已连接 / 2 正在连 / 3 正在断——健康检查看它
function isReady() {
    return mongoose.connection.readyState === 1
}
```

两个要点：

1. **syncIndexes 等索引就绪再接流量**：`unique` 是索引声明，驱动**异步建**，不等它就放请求进来，会有一个「重复 email 能写进去」的窗口
2. **readyState 是唯一可靠信号**：`/health` 接口、优雅退出都看它，别靠「没报错」猜连接状态

启动时机是**先连库，成功后再监听端口**——数据库连不上就退出进程，不带病启动：

> 摘自 `./code/MongoDB 操作/src/server.js`

```js
async function main() {
    try {
        await connectDb()
    } catch (err) {
        console.error('[server] MongoDB 初始化失败…：', err.message)
        process.exit(1)
    }
    const app = createApp()
    app.listen(port, () => { console.log(`[server] koa 已启动：http://127.0.0.1:${port}`) })

    // 优雅退出：断开连接再退出进程
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, async () => { await disconnectDb(); process.exit(0) })
    }
}
```

## Schema 与模型：校验发生在什么时候

> 摘自 `./code/MongoDB 操作/src/models/user.js`

```js
const userSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true }, // unique 是索引声明，不是校验！
    username: { type: String, required: true },
    phone: { type: String, default: '' },
    age: { type: Number, default: 0, min: 0, max: 150 },
    status: { type: Number, enum: [1, 2, 3], default: 1 }, // 1 正常 / 2 冻结 / 3 注销：enum 在客户端拦
    balance: { type: Number, default: 0 },
    created_at: { type: Date, default: Date.now }
})
```

| 约束 | 生效位置 | 时机 | HTTP 映射 |
|------|---------|------|----------|
| `required` / `enum` / `min` / `default` | Mongoose 客户端 | 写入前就拦（`ValidationError`） | 422 |
| `unique` | MongoDB 服务端 | 驱动替你建唯一索引，重复写入报 **E11000** | 409 |

**最容易误解的一点：`unique: true` 不是校验，是索引声明**——重复 email 不走 `ValidationError`，是服务端索引报错，错误码 11000。两类错误在错误中间件里分开翻译（见下文）。

订单的关联字段与索引声明：

> 摘自 `./code/MongoDB 操作/src/models/order.js`

```js
const orderSchema = new mongoose.Schema({
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: Number, enum: [1, 2, 3], default: 1 },
    created_at: { type: Date, default: Date.now }
})
// 索引声明在 Schema 上、启动时 syncIndexes 同步：索引是 schema 的一部分，跟着代码走
orderSchema.index({ user_id: 1, created_at: -1 })
```

`ref: 'User'` 只是**告诉 Mongoose 这个 ObjectId 指向哪个 Model**，库里存的仍然是普通 ObjectId——不 `populate` 就只能拿到 id（见下文）。

## koa2 组装：中间件顺序就是洋葱层次

koa2 的中间件是洋葱模型：先 `use` 的在最外圈，`await next()` 前的代码是「进」，后面的是「出」。所以**错误处理必须第一个注册**，才能接住后面所有中间件抛出的错误：

> 摘自 `./code/MongoDB 操作/src/app.js`

```js
const app = new Koa()

// 最外圈：先注册的中间件包住后面所有中间件，错误在这里统一翻译成 HTTP 状态码
app.use(errorHandler)
// 健康检查：连接状态位是唯一可靠信号
app.use(async (ctx, next) => {
    if (ctx.path === '/health') { ctx.body = { ok: isReady() }; return }
    await next()
})
// body 解析：POST/PUT 的 JSON 从这里进 ctx.request.body
app.use(bodyParser())
// 业务路由
app.use(userRoutes.routes()).use(userRoutes.allowedMethods())
app.use(orderRoutes.routes()).use(orderRoutes.allowedMethods())
// 404 兜底：没有路由接住的请求统一走这里
app.use(async ctx => { ctx.status = 404; ctx.body = { message: `not found: ${ctx.method} ${ctx.url}` } })
```

错误中间件把「数据库世界的错误」翻译成「HTTP 世界的状态码」，四类翻译关系：

> 摘自 `./code/MongoDB 操作/src/middleware/errorHandler.js`

```js
try {
    await next()
} catch (err) {
    if (err instanceof HttpError) {                    // ① service 抛的业务错：404/409/400 按 status 原样返回
        ctx.status = err.status; ctx.body = { message: err.message }
    } else if (err.name === 'ValidationError') {       // ② Mongoose 校验失败（required/enum）→ 422
        ctx.status = 422; ctx.body = { message: '参数校验失败', details: … }
    } else if (err.code === 11000) {                   // ③ 唯一索引冲突（email 重复）→ 409
        ctx.status = 409; ctx.body = { message: `唯一键冲突：${dupKey} 已存在` }
    } else if (err.name === 'CastError') {             // ④ ObjectId 转换失败 → 400
        ctx.status = 400; ctx.body = { message: `参数格式错误：…` }
    } else {                                           // ⑤ 兜底：500，细节只进日志不裸奔给客户端
        ctx.status = 500; ctx.body = { message: '服务器内部错误' }
        ctx.app.emit('error', err, ctx)
    }
}
```

这套映射接住了《MongoDB 基础》埋的伏笔：接口入参里的 `_id` 不校验，非法字符串会在驱动层抛错，以 500 的形式冒给用户——service 层统一用 `assertValidId`（`/^[0-9a-f]{24}$/`）前置校验，CastError 再兜一层底。

## 接口实测：用户 CRUD

service 层的两条更新路径差别是重点：

> 摘自 `./code/MongoDB 操作/src/services/userService.js`

```js
const UPDATABLE = ['username', 'phone', 'age', 'status']  // 字段白名单：balance 这种敏感字段不许从请求体改

async function updateUser(id, patch) {
    const user = await User.findById(id)
    if (!user) throw new HttpError(404, '用户不存在')
    // 文档实例路径：save() 会走 Schema 校验；Model 条件更新 updateOne 会绕过校验
    for (const key of UPDATABLE) {
        if (patch[key] !== undefined) user[key] = patch[key]
    }
    return user.save()
}

async function deleteUser(id) {
    const { deletedCount } = await User.deleteOne({ _id: new ObjectId(id) })
    if (deletedCount === 0) throw new HttpError(404, '用户不存在')  // deletedCount=0 = 目标不存在
}
```

curl 实测（`_id` 以实际返回为准）：

```txt
$ curl -s -w "\n%{http_code}" -X POST http://127.0.0.1:3001/users \
    -H "Content-Type: application/json" -d '{"email":"zhangsan@example.com","username":"假冒张三"}'
{"message":"唯一键冲突：email 已存在"}
409                                        ← E11000 被翻译成 409，不是 500

$ curl -s -w "\n%{http_code}" -X POST http://127.0.0.1:3001/users \
    -H "Content-Type: application/json" -d '{"email":"x@test.com"}'
{"message":"参数校验失败","details":["Path `username` is required."]}
422                                        ← required 在客户端就拦住

$ curl -s -w "\n%{http_code}" http://127.0.0.1:3001/users/abc
{"message":"_id 必须是 24 位十六进制字符串"}
400                                        ← 非法 _id 前置校验，接住基础篇的伏笔

$ curl -s -X PUT http://127.0.0.1:3001/users/<id> -H "Content-Type: application/json" \
    -d '{"username":"演示用户改","balance":99999,"status":3}'
{"_id":"…","username":"演示用户改","balance":0,"status":3,…}
                                            ← balance=99999 被白名单拦下，余额没被改
```

列表接口用 `_id` 游标分页（基础篇讲过原理，这里是工程落地）：

```txt
$ curl -s "http://127.0.0.1:3001/users?limit=2&after=<上一页末条 _id>"
[{"_id":"…c22ce747","email":"lisi@example.com","username":"李四",…},
 {"_id":"…c22ce748","email":"wangwu@example.com","username":"王五",…}]
```

## 关联查询：populate 的本质是再查一次

> 摘自 `./code/MongoDB 操作/src/services/orderService.js`

```js
// 订单列表：populate 把 user_id 换成用户文档（字段裁剪到 username/email）
async function listOrders({ user_id, limit = 10 }) {
    const cond = user_id ? { user_id: new ObjectId(user_id) } : {}
    return Order.find(cond)
        .sort({ created_at: -1, _id: -1 })
        .limit(Number(limit))
        .populate('user_id', 'username email')
}
```

```txt
$ curl -s "http://127.0.0.1:3001/orders?user_id=<张三的 _id>&limit=2"
[{"_id":"…71d","amount":299.5,"status":1,"created_at":"2024-03-10T01:15:00.000Z",
  "user_id":{"_id":"…711","email":"zhangsan@example.com","username":"张三"}},
 {"_id":"…71c","amount":199,"status":1,"created_at":"2024-02-20T06:30:00.000Z",
  "user_id":{…}}]
```

三个要点：

- `populate('user_id', 'username email')` 的第二个参数是**字段裁剪**——别把用户整篇文档（含 balance）吐给订单列表
- mongoose 对一页订单是**按 `$in` 批量查一次**用户表的，不是逐条 N+1；但**循环里逐条 populate** 就是 Mongo 版 N+1，批量场景用一次 `find({_id: {$in: ids}})` 自行组装
- populate **没有 JOIN 的性能魔法**，本质是「再发一次查询」——省的是代码，不是查询次数

## 下单事务：条件更新防超卖 + session 兜底

> 摘自 `./code/MongoDB 操作/src/services/orderService.js`

```js
async function createOrder({ user_id, product_id, quantity = 1 }) {
    const session = await mongoose.startSession()
    try {
        session.startTransaction()
        // ① 扣库存：条件里带 stock >= quantity，原子防超卖
        const dec = await Product.updateOne(
            { _id: pid, stock: { $gte: quantity } },
            { $inc: { stock: -quantity } },
            { session }
        )
        if (dec.matchedCount === 0) {
            throw new HttpError(409, '库存不足（或商品不存在）')  // 抛错 → abort 整体回滚
        }
        // ② 按商品价算金额（同一 session 里读，保证和扣的是同一个版本）
        const product = await Product.findById(pid).session(session)
        // ③ 建订单：每一步都带 { session }，漏传的语句不在事务里
        const [order] = await Order.create(
            [{ user_id: uid, product_id: pid, amount: product.price * quantity, status: 1 }],
            { session }
        )
        await session.commitTransaction()
        return order
    } catch (err) {
        await session.abortTransaction()  // 任一步抛错整体回滚：库存不会少、订单不会多
        throw err
    } finally {
        await session.endSession()
    }
}
```

**防超卖的关键是「库存够不够」写进更新条件**：`stock >= quantity` 命中 0 条就是库存不足，配合事务回滚，并发下也不会扣成负数。curl 实测（耳机库存 100）：

```txt
$ curl -s -w "\n%{http_code}" -X POST http://127.0.0.1:3001/orders \
    -H "Content-Type: application/json" -d '{"user_id":"<张三>","product_id":"<耳机>","quantity":2}'
{"user_id":"…","product_id":"…","amount":398,"status":1,"_id":"…","created_at":"…"}
201                                        ← 下单成功：库存 100→98，订单 12→13

$ curl -s -w "\n%{http_code}" -X POST http://127.0.0.1:3001/orders \
    -H "Content-Type: application/json" -d '{"user_id":"<张三>","product_id":"<耳机>","quantity":999}'
{"message":"库存不足（或商品不存在）"}
409                                        ← 条件更新命中 0 条 → 事务回滚，库存纹丝不动
```

事务的前提和坑见《MongoDB 基础》事务一节：服务必须副本集模式、每步带 `{ session }`、能用单文档原子操作解决的别上事务。

## 聚合报表：接口里怎么用

> 摘自 `./code/MongoDB 操作/src/services/orderService.js`

```js
// 月度报表：$match → $group($month) → $sort，对标 SQL 的 GROUP BY year/month
async function monthlyReport() {
    return Order.aggregate([
        { $match: { status: 1 } },
        { $group: {
            _id: { year: { $year: '$created_at' }, month: { $month: '$created_at' } },
            total: { $sum: '$amount' },
            count: { $sum: 1 }
        }},
        { $sort: { '_id.year': 1, '_id.month': 1 } }
    ])
}
```

```txt
$ curl -s http://127.0.0.1:3001/orders/report/monthly
[{"_id":{"year":2024,"month":1},"total":1078.8,"count":4},
 {"_id":{"year":2024,"month":2},"total":1558,"count":4},
 {"_id":{"year":2024,"month":3},"total":2648.5,"count":4}]
```

管道语法与《MongoDB 基础》完全一致，Node 侧就是 `aggregate()` 的 stages 数组；工程纪律不变：`$match` 尽量靠前、关联字段要么 `$unwind` 摊平要么点号路径取。

## 生产实践清单

| 实践 | 理由 | 出处 |
|------|------|------|
| 启动时等 `syncIndexes()` 再接流量 | unique 索引异步建，不等会有重复数据窗口 | 连接 |
| `readyState` 做健康检查 | 连接状态位是唯一可靠信号 | 连接 |
| 先连库成功再监听端口 | 数据库挂了就退出，不带病启动 | 连接 |
| 错误中间件第一个注册 | 洋葱模型里先 use 的在最外圈，才能接住所有错误 | koa 组装 |
| ValidationError→422 / E11000→409 / CastError→400 | 数据库错误翻译成 HTTP 语义，别让用户看 500 | koa 组装 |
| 更新走文档实例 `save()` | Model 条件更新绕过 Schema 校验，脏数据风险 | 接口实测 |
| 更新字段白名单 | 防止 balance/status 从请求体直接改掉 | 接口实测 |
| populate 第二个参数裁剪字段 | 别把用户整篇文档吐给订单列表 | 关联查询 |
| 防超卖写进更新条件（`stock >= quantity`） | 条件更新原子生效，事务兜底回滚 | 下单事务 |
| 事务每步带 `{ session }` | 漏传的语句不在事务里，回滚不覆盖它 | 下单事务 |
| 索引声明在 Schema、`syncIndexes` 同步 | 索引是 schema 的一部分，跟着代码走 | Schema |

NestJS 里这一切的集成姿势（`MongooseModule`、注入 Model）见《NestJS 入门 · 数据库与缓存集成》；驱动层的 CRUD/索引/事务见[《MongoDB 基础》](./MongoDB%20基础)。
