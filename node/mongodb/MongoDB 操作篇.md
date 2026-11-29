# MongoDB 操作篇

> 配套工程 `code/mongo-demo`（官方 `mongodb` 驱动 + Mongoose），基础篇 01~08、进阶篇 09~14 的脚本共用同一个工程，全部已实跑验证（MongoDB 9.0 容器，单节点副本集）。服务启动与事务前提见《MongoDB 进阶》篇首「环境准备」。

## 环境准备

```bash
cd code/mongo-demo
cp .env.example .env    # MONGO_URI=mongodb://127.0.0.1:27017/mongo_demo
npm install
npm run connect         # ping 一下，连得上就绪
```

注意：跑《MongoDB 进阶》的多文档事务（`npm run tx`）前，服务必须是**副本集模式**（单节点副本集即可），standalone 的 mongod 会在 `startTransaction` 一步报错——这是操作篇和进阶篇共用环境时最常见的一次踩坑。

---

## ① 两条操作路径：原生驱动与 Mongoose

Mongo 侧有两条路，本篇两张卡都讲清楚：

| 维度 | 原生 `mongodb` 驱动 | Mongoose（ODM） |
|------|--------------------|-----------------|
| 心智 | collection → 方法，**同名同义**（`db.users.find()` → `coll.find()`） | Schema → Model → 文档实例 |
| 校验 | 无，写进去什么就是什么 | Schema 层校验（`required` / `enum` / `unique` 索引） |
| 适合 | 一次性脚本、运维工具、精确控制管道 | 业务工程：模型即文档 |
| 本篇脚本 | 01 / 02 / 03 / 09 / 10 / 11 | 04 / 05 / 06 / 07 / 08 / 12 / 13 / 14 |

`mongosh` 里的 `db.users.find()` 在驱动里就是 `users.find()`——方法同名，只是 `db.users` 换成了 collection 对象（基础篇已验证）。业务系统推荐 Mongoose，下面按工程化顺序展开。

---

## ② 连接管理：全局单例与 readyState

> 摘自 `src/04-mongoose-connect.js`（运行：`npm run mconnect`）

```js
const mongoose = require('mongoose')

// 本地默认连 myapp 库；生产把连接串放到 .env 的 MONGO_URI 里
const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/myapp'

mongoose.connect(uri)
    .then(() => console.log('MongoDB 连接成功'))
    .catch(err => console.error('连接失败', err))
```

```txt
MongoDB 连接成功

=== 连接状态 ===
  mongoose.connection.readyState = 1 （1 = 已连接）
  disconnect() 之后 readyState = 0 （0 = 已断开）
```

三个要点：

| 要点 | 说明 |
|------|------|
| **全局单例连接** | 和原生驱动的 `MongoClient` 不同，`mongoose.connect()` 建的是进程级单例，脚本跑完要自己 `mongoose.disconnect()`，否则进程不退出 |
| **readyState 状态位** | 0 断开 / 1 已连接 / 2 正在连 / 3 正在断；健康检查、优雅退出都看它 |
| **副本集连接串** | 事务场景连 `mongodb://host:27017/db?replicaSet=rs0`；读写分离加 `readPreference=secondary`（进阶篇 13 脚本逐值验证过合法值） |

工程化建议：把连接包成一个模块，应用启动时 `connect`，退出钩子里 `disconnect`（NestJS 里对应 `MongooseModule.forRoot` + `onApplicationShutdown`）。

---

## ③ Schema 与模型：校验发生在什么时候

> 摘自 `src/05-model.js`（运行：`npm run model`）

```js
const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    age:  { type: Number, default: 0 },
    email: { type: String, unique: true },
    hobbies: [String],
    createdAt: { type: Date, default: Date.now }
})
const User = mongoose.model('User', userSchema)
```

**最容易误解的一点：`unique: true` 不是校验，是索引声明**。实测：

```txt
=== 5. Schema 约束都在什么时候生效 ===
  少传 required 字段 → ValidationError：Path `name` is required.
  重复 email（unique）→ 由服务端唯一索引拦住，err.code = 11000
  age 没传时 default: 0 生效 → 0
```

| 约束 | 生效位置 | 时机 |
|------|---------|------|
| `required` / `default` / `enum` | Mongoose 客户端 | 写入前就能拦（抛 `ValidationError`） |
| `unique` | MongoDB 服务端 | 驱动替你建唯一索引，重复写入报 **E11000** |

因为唯一索引是**异步建的**，脚本里要 `await User.init()` 等索引就绪再测重复写入——应用启动时同样建议等 `init()`（或 `syncIndexes()`）完成再接流量。

---

## ④ CRUD：文档实例与两条更新路径

> 摘自 `src/05-model.js`（运行：`npm run model`）

```js
// 创建
const created = await User.create({ name: '张三', age: 25 })
// 查询
const found = await User.find({ age: { $gt: 18 } })
const byId  = await User.findById(created._id)
// 更新（文档实例路径）
byId.age = 26
await byId.save()
// 更新（Model 路径）
await User.updateOne({ _id: created._id }, { $set: { age: 26 } })
// 删除
await User.deleteOne({ _id: created._id })
```

两条更新路径的差别是重点：

| 路径 | 写法 | Schema 校验 | 适用 |
|------|------|------------|------|
| 文档实例 | `doc.age = 26; doc.save()` | ✅ 走校验与 setter | 业务字段更新 |
| Model 条件更新 | `User.updateOne(cond, { $set })` | ❌ 绕过校验 | 精确改写、原子自增 |

`updateOne` / `findById` 这些方法与原生驱动的 collection 方法一一对应，多出来的是**文档实例**：`findById` 拿到的是 `User` 实例，能直接读 `.name`、能 `save()`。

---

## ⑤ 关联与 populate：本质是再查一次

> 摘自 `src/06-embed-vs-ref.js`（运行：`npm run embed`）

```js
// 订单引用用户 ID
const orderSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    total: Number,
    items: [String]
})
// 查询时 populate
const orders = await Order.find().populate('userId')
```

```txt
=== 3. populate：让驱动替我们发这第二次查询 ===
  populate 之后 userId 已经是文档： 张三 ，total = 99
  populate 的本质还是"再查一次"：它省的是代码，不是查询次数
```

三个要点：

- `ref: 'User'` 只是**告诉 Mongoose 这个 ObjectId 指向哪个 Model**，库里存的仍然是普通 ObjectId；不 `populate` 就只能拿到 id
- `populate` = 自动发第二次查询，**没有 JOIN 的性能魔法**；循环里逐条 populate 就是 Mongo 版的 N+1，批量场景用一次 `find({_id: {$in: ids}})` 自行组装
- 嵌入 vs 引用的选型判断（何时不需要 populate）见基础篇「文档关系设计」，一句话：总是一起读、量小、不单独变化 → 嵌入

---

## ⑥ 聚合管道：Node 侧就是 stages 数组

> 摘自 `src/11-aggregate.js`（运行：`npm run aggregate`）

进阶篇的所有管道语法在 Node 侧原样可用——`aggregate()` 的参数就是 stages 数组：

```js
const pipeline = [
  { $match: { status: 'paid' } },
  { $group: { _id: '$productId', total: { $sum: '$amount' } } },
  { $sort: { total: -1 } },
  { $limit: 10 },
]
const top10 = await Order.aggregate(pipeline)
```

```txt
=== $lookup + $unwind（关联聚合）===
   张三 累计消费 200
  $unwind 会把 $lookup 产生的数组摊平：$lookup 后 user 是数组，$unwind 后才是对象

阶段顺序很关键：$match 越靠前，后面要处理的数据越少（先用索引过滤，再分组）
  不 $unwind 也能过滤：用 user.0.name 这种点号路径 → 张三的订单数 = 2
```

工程纪律：`$match` 尽量靠前（先吃索引再聚合）；`$lookup` 出来的关联字段是数组，要么 `$unwind` 摊平，要么用 `user.0.name` 点号路径直接取。

---

## ⑦ 事务：startSession 与回滚验证

> 摘自 `src/12-transaction.js`（运行：`npm run tx`）

```js
const session = await mongoose.startSession()
try {
    session.startTransaction()
    // 扣库存与建订单都在同一 session 里
    await Product.updateOne({ _id }, { $inc: { stock: -1 } }, { session })
    await Order.create([{ amount: 399 }], { session })   // 传 { session } 才在事务内
    await session.commitTransaction()
} catch (e) {
    await session.abortTransaction()   // 任一步抛错整体回滚
    throw e
} finally {
    await session.endSession()
}
```

实测（分支二故意让建订单缺字段，验证整体回滚）：

```txt
=== 分支二：订单缺金额（应 rollback）===
  被校验拦住 → ValidationError：Path `amount` is required.
  库存 = 4 （没被多扣 1）
  订单数 = 1 （没多出一条脏订单）

结论：会话把「扣库存 + 建订单」绑成一笔事务，中间任一步抛错就整体回滚
```

两个前提别忘：

- **服务必须副本集模式**（单节点副本集即可，见「环境准备」），standalone 直接报错
- 事务里的**每一步都要带 `{ session }`**——漏传的语句不在事务里，等于白开

生产里更推荐 `withTransaction` 包装（自动重试 transient 错误）：`await mongoose.connection.transaction(async s => { ... })`。

---

## ⑧ 索引与 explain：Schema 上声明、启动时同步

> 摘自 `src/09-index.js` 与 `src/10-explain.js`（运行：`npm run index` / `npm run explain`）

```js
// 索引在 Schema 上声明
ProductSchema.index({ name: 1 }, { unique: true })
ProductSchema.index({ createdAt: 1, status: 1 })   // 复合索引
// 启动时同步到服务端
await mongoose.connection.syncIndexes()
```

explain 的三列读法（`executionStats`）在进阶篇已逐条验证，Node 侧用法一致：

```js
const p = await coll.find(cond).explain('executionStats')
// p.executionStats.totalDocsExamined 扫了多少 / nReturned 返回多少 / executionTimeMillis 耗时
```

```txt
=== 4. 覆盖索引 ===
  只查索引里的两列 → stage = PROJECTION_COVERED / IXSCAN ，totalDocsExamined = 0 （0 = 没回表读文档）
  同条件查全列     → stage = FETCH / IXSCAN ，totalDocsExamined = 0 （FETCH 就是回表）
```

慢查询排查的完整链路（profiling → `system.profile` → explain → 补索引）见进阶篇「生产场景：慢查询排查」。

---

## ⑨ 生产实践清单

| 实践 | 理由 | 出处 |
|------|------|------|
| 连接单例 + readyState 健康检查 | `connect()` 是全局的，状态位是唯一可靠信号 | ② |
| 启动时等 `init()` / `syncIndexes()` | unique 索引异步建，不等就接流量会有重复数据窗口 | ③ |
| 写路径尽量走文档实例 `save()` | Model 条件更新绕过 Schema 校验，脏数据风险 | ④ |
| 循环 populate 是 N+1，批量 `$in` 自行组装 | populate 不是 JOIN，性能上就是第二次查询 | ⑤ |
| `$match` 靠前的管道 + 少 `$unwind` | 聚合性能的第一杠杆是减少进入后续阶段的数据量 | ⑥ |
| 事务每步都带 `{ session }` | 漏传的语句不在事务里，回滚不覆盖它 | ⑦ |
| 事务服务必须副本集 | standalone `startTransaction` 直接报错 | ⑦ |
| 索引声明在 Schema、`syncIndexes()` 同步 | 索引是 schema 的一部分，跟着代码走 | ⑧ |
| TTL 索引 + 按日期分集合 | 日志类数据的两个标准姿势（基础篇实跑） | 基础篇 |

**下一步**：NestJS 里这一切的集成姿势（`MongooseModule`、注入 Model、事务的注入式用法）见《NestJS 入门 · 数据库与缓存集成》；副本集读写分离与分片的运维细节见《MongoDB 进阶》。
