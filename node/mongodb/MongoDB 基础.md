# MongoDB 基础

## 环境准备

### 启动 MongoDB（单节点副本集）

本篇的多文档事务要求 MongoDB 以**副本集模式**运行（单机 standalone 直接拒绝事务），所以本地用「单节点副本集」启动——这是本地开发跑事务的标准姿势：

```bash
# ① 启动单节点副本集（Docker 方式）
docker run -d --name mongo-demo -p 27017:27017 mongodb/mongodb-community-server:latest --replSet rs0

# ② 初始化副本集（只需一次，mongosh 里执行；members 的 host 必须显式写 localhost:27017）
docker exec mongo-demo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
```

> ⚠️ `rs.initiate()` **不带参数**也能初始化成功，但成员 host 会被注册成容器主机名（一串容器 ID）——容器内自检一切正常，宿主机驱动连过来时按成员列表解析那个主机名，直接 `getaddrinfo ENOTFOUND`。所以 host 必须显式写成 `localhost:27017`（端口映射后宿主机可达）。

### 一条命令初始化演示数据

```bash
cd code/MongoDB 基础
cp .env.example .env     # MONGO_URI=mongodb://127.0.0.1:27017/mongo_demo
npm install
npm run init             # drop 旧集合 → 建索引 → 插入演示数据，幂等可重跑
```

演示数据与《MySQL 进阶》的 `mysql_demo` 库**同一套设计**（users / products / orders 三张表，字段与取值一致）：MySQL 的自增主键换成 `_id`（ObjectId），整数外键换成 ObjectId 引用，其余字段名原样保留——两篇对照着看，概念迁移零成本。

> 摘自 `./code/MongoDB 基础/src/init.js`（运行：`npm run init`）

```javascript
// 与 mysql_demo.users 的 5 行一致：张三/李四/王五 是「有订单三人组」，
// 赵六（status=2 冻结）与钱七（零余额、无订单）用来演示条件过滤的对照组
const USERS = [
    { email: 'zhangsan@example.com', username: '张三', phone: '13800138000', age: 28, status: 1, balance: 1000.0, created_at: new Date('2024-01-01T09:00:00') },
    // … 李四 500 / 王五 300 / 赵六 200（status=2）/ 钱七 0
]
// 与 mysql_demo.orders 的 12 行一致：1~3 月各 4 笔，给「按月聚合」「消费排行」用
const ORDERS = [ /* { user: 0, amount: 99.9, status: 1, created_at: … } × 12 */ ]

// 建索引：对应 MySQL 建表语句里的索引
await users.createIndex({ email: 1 }, { unique: true })          // ↔ UNIQUE KEY uq_email (email)
await orders.createIndex({ user_id: 1, created_at: -1 })         // ↔ KEY idx_user_created (user_id, created_at)
// products 刻意不建二级索引：stock 区分度低且更新频繁（与 mysql_demo 的设计一致）

await orders.insertMany(ORDERS.map(o => ({ ...o, user_id: ids[o.user] })))  // 外键整数 → ObjectId 引用
```

实测输出（`npm run init`，`_id` 每次生成不同）：

```txt
=== 4. 校验 ===
  users = 5 ，products = 5 ，orders = 12 （预期 5 / 5 / 12）
  张三的文档 → {"_id":"6b0e57bcba3acd3f1b86a546","email":"zhangsan@example.com","username":"张三","phone":"13800138000","age":28,"status":1,"balance":1000,"created_at":"2024-01-01T01:00:00.000Z"}
  对照：MySQL 里是一行(id=1, balance=1000.00...)，MongoDB 里是一个文档，字段一一对应
```

之后每个小节都基于这套数据讲解；任何脚本把数据跑乱了，重跑一次 `npm run init` 即可。

## 什么是 NoSQL 与文档型数据库

MongoDB 是一个**文档型数据库**，数据以 JSON 风格的文档存储，没有固定的表结构（Schema）——同一集合里的两个文档可以有不同字段。

### 与 MySQL 的类比

| MySQL | MongoDB |
|-------|---------|
| 数据库（Database） | 数据库（Database） |
| 表（Table） | 集合（Collection） |
| 行（Row） | 文档（Document） |
| 列（Column） | 字段（Field） |
| 主键自增 id | `_id`（ObjectId，自动生成） |
| 外键整数（user_id=1） | ObjectId 引用（user_id=ObjectId(...)） |

`mongosh` 里的 `db.users.find()`，在 Node 驱动里就是 `users.find()`——**方法同名**，只是 `db.users` 换成了 collection 对象。本篇所有示例都能在 mongosh 里原样重放。

### 文档示例

张三的文档（上面 init 的实测输出）已经能看到形态：支持嵌套对象和数组（比如给用户加一个 `hobbies: ['篮球', '阅读']` 或 `address: { city: '深圳' }` 都不需要改「表结构」），底层存储是 **BSON（Binary JSON）**。

### `_id` 与 ObjectId

`_id` 不用自己生成：驱动在插入前用 `ObjectId` 造好。它一共只有 12 个字节，前 4 字节是创建时间戳，所以**按 `_id` 排序 ≈ 按插入时间排序**（这也是后面游标分页敢拿 `_id` 当游标的原因）。这段不连库就能跑：

> 摘自 `./code/MongoDB 基础/src/03-objectid.js`（运行：`npm run objectid`）

```javascript
const { ObjectId } = require('mongodb')
// …
const id = new ObjectId()
// …
const hex = id.toString()
console.log('  十六进制长度 =', hex.length, '位 =', hex.length / 2, '字节')
console.log('  前 4 字节 =', hex.slice(0, 8), '→ 时间戳', id.getTimestamp().toISOString())
```

实测输出（`npm run objectid`）：

```
=== 1. 新生成一个 _id ===
  ObjectId = 6b0e579cd250bd8b876fd1df
  类型 = ObjectId （BSON 类型，不是字符串）
=== 2. 12 个字节里装了什么 ===
  十六进制长度 = 24 位 = 12 字节
  前 4 字节 = 6b0e579c → 时间戳 2026-12-01T05:14:04.000Z
  时间戳只精确到秒，同一秒内的并发插入靠后 8 字节区分
  所以按 _id 排序 ≈ 按插入时间排序（这也是游标分页敢用 _id 当游标的原因）
=== 3. 字符串与 ObjectId 互转 ===
  用字符串还原后 equals() = true
  存进 JSON 会变成字符串，取出来必须再 new ObjectId() 才能当 _id 用
=== 4. 校验一个 _id 字符串 ===
  ObjectId.isValid(24 位十六进制) = true
  只认 24 位十六进制：/^[0-9a-f]{24}$/.test(hex) = true
  new ObjectId("abc") 直接抛错 → BSONError: input must be a 24 character hex string, 12 byte Uint8Array, or an integer
```

注意最后一个报错：**字符串长度不对会直接抛 `BSONError`**，所以接口入参里的 `_id` 要先校验（`/^[0-9a-f]{24}$/`），否则错误会以 500 的形式冒到用户面前。

## 基本 CRUD

### 查询

> 摘自 `./code/MongoDB 基础/src/02-crud.js`（运行：`npm run crud`）

```javascript
const all = await users.find().toArray()
const normal = await users.find({ status: 1 }).toArray()           // 等值条件：对标 WHERE status = 1
const rich = await users.find({ balance: { $gt: 300 } }).toArray() // $gt：对标 WHERE balance > 300
const zhang = await users.find({ username: /张/ }).toArray()       // 正则：对标 WHERE username LIKE '%张%'
const ages = await users.find({ age: { $in: [25, 28] } }).toArray() // $in：对标 WHERE age IN (25, 28)
// 排序 + 限制：对标 ORDER BY ... LIMIT
const top3 = await users.find({}, { sort: { balance: -1 }, limit: 3 }).toArray()
```

驱动返回的是**游标**，`.toArray()` 才会真的把文档取回来；`findOne` 返回文档本身，**找不到返回 `null`**（不判空就是 NPE 的温床）。

实测输出（`npm run crud`）：

```txt
=== 1. 查询：find() 与查询操作符 ===
  find() 全部 → 5 人： 张三、李四、王五、赵六、钱七
  find({ status: 1 }) → 张三、李四、王五、钱七 （status=1 正常；赵六 status=2 被滤掉）
  find({ balance: { $gt: 300 } }) → 张三、李四
  find({ username: /张/ }) → 张三
  find({ age: { $in: [25, 28] } }) → 张三、李四
  find({}).sort({ balance: -1 }).limit(3) → 张三、李四、王五 （余额前三）
```

投影（projection）是第二个参数：只取需要的字段、`_id` 显式排掉，接口别把整篇文档吐给前端。

### 插入

> 摘自 `./code/MongoDB 基础/src/02-crud.js`（运行：`npm run crud`）

```javascript
const one = await users.insertOne({ email: 'demo-new@test.com', username: '演示用户', age: 20, status: 1, balance: 0, created_at: new Date() })
const many = await users.insertMany([
    { email: 'demo-a@test.com', username: '演示甲', /* … */ },
    { email: 'demo-b@test.com', username: '演示乙', /* … */ }
])
```

`insertOne` 返回 `insertedId`——`_id` 是**驱动在客户端生成**的（见上文 ObjectId）；`insertMany` 返回 `insertedCount`。批量插入一次网络往返，比循环 `insertOne` 快。

### 更新

> 摘自 `./code/MongoDB 基础/src/02-crud.js`（运行：`npm run crud`）

```javascript
const upd = await users.updateOne({ email: 'demo-new@test.com' }, { $set: { balance: 100 } })
const inc = await users.updateOne({ email: 'demo-new@test.com' }, { $inc: { balance: 100 } }) // 原子自增
```

`$set` 是"只改这几个字段"，**不写操作符直接传文档会整条替换**；`$inc` 对标 `SET balance = balance + 100`，并发下也安全。返回里 `matchedCount` 是匹配到几条、`modifiedCount` 是真正改了几条——两者不相等，说明文档本来就是这个值（对标 MySQL 的 `affectedRows` 语义）。

### 删除

> 摘自 `./code/MongoDB 基础/src/02-crud.js`（运行：`npm run crud`）

```javascript
const del = await users.deleteOne({ email: 'demo-new@test.com' })
const delMany = await users.deleteMany({ email: /^demo-/ })
```

`deleteMany` 的 `deletedCount` 命中 0 条时就是 0，常用来判断"目标文档到底存不存在"；**`deleteMany({})` 不带条件 = 删光整个集合**，等同 `TRUNCATE`，千万当心。

### 分页：skip/limit 与 _id 游标

> 摘自 `./code/MongoDB 基础/src/02-crud.js`（运行：`npm run crud`）

```javascript
// 写法一：skip/limit——对标 LIMIT 3 OFFSET 3；skip 越大越慢（服务端要「数着跳过」）
const page2 = await orders.find().sort({ _id: 1 }).skip(3).limit(3).toArray()
// 写法二：_id 游标——拿上一页最后一条的 _id 当条件，翻多深都一样快
const firstPage = await orders.find().sort({ _id: 1 }).limit(3).toArray()
const lastId = firstPage[firstPage.length - 1]._id
const next = await orders.find({ _id: { $gt: lastId } }).sort({ _id: 1 }).limit(3).toArray()
```

实测输出：

```txt
=== 5. 分页：skip/limit 与 _id 游标 ===
  skip(3).limit(3) → 第 2 页 3 笔，金额： 59.9、129、499
  游标分页（_id > 上一页末条）→ 下一页 3 笔，金额： 59.9、129、499
```

列表接口的标准姿势是游标分页：`_id` 前 4 字节是插入时间戳（见上文），按 `_id` 排序天然有序，`$gt` 是范围查询，翻第 100 页和第 1 页一样快；代价是「跳转到第 N 页」这种 UI 需求要退化成连续翻页或改用 `skip`。

## 索引

### 索引怎么建

init 建了两个索引（对应 MySQL 建表语句）：`users` 上的 email 唯一索引、`orders` 上的 `(user_id, created_at)` 复合索引。自己建就是 `createIndex`：

> 摘自 `./code/MongoDB 基础/src/09-index.js`（运行：`npm run index`）

```javascript
await users.createIndex({ email: 1 }, { unique: true })   // 唯一索引，1 升序 / -1 降序
await orders.createIndex({ user_id: 1, created_at: -1 })  // 复合索引
// createIndex 是幂等的：索引已存在时不报错，直接返回索引名
```

索引不是白建的——每个索引都拖慢写入、占内存，**按真实查询建**（等值列在前、范围列在后），别按想象建。

### 唯一索引：E11000

唯一索引的冲突由**服务端**拦下，错误码是 `E11000`：

> 摘自 `./code/MongoDB 基础/src/09-index.js`（运行：`npm run index`）

```javascript
try {
    await users.insertOne({ email: 'zhangsan@example.com', username: '假冒张三' }) // 重复 email
} catch (err) {
    // err.code === 11000：接口层应转成 409 冲突，而不是让用户看 500
}
```

```txt
=== 2. 唯一索引：重复 email 会被服务端拦下 ===
  重复 email → code = 11000 （11000 = 唯一索引冲突，接口层应转成 409 而不是 500）
```

### 复合索引最左前缀（和 MySQL 一样）

`{ user_id: 1, created_at: -1 }` 这个复合索引：查询条件带最左列 `user_id` 才用得上；跳过它直接查 `created_at`，索引失效退化成全集合扫描（COLLSCAN）：

> 摘自 `./code/MongoDB 基础/src/09-index.js`（运行：`npm run index`；脚本会临时插 600 笔订单让数字有区分度）

```javascript
// ✅ 等值命中最左列
await orders.find({ user_id: uids[0] })
// ✅ 等值 + 范围（最左列在，后面的列才能接着用）
await orders.find({ user_id: uids[0], created_at: { $gt: new Date('2024-06-01') } })
// ❌ 跳过了最左列 user_id：复合索引用不上
await orders.find({ created_at: { $gt: new Date('2024-11-01') } })
```

实测输出（explain 摘要）：

```txt
=== 4. 复合索引 { user_id: 1, created_at: -1 } 的最左前缀 ===
  user_id 等值                     stage = FETCH / IXSCAN  docsExamined = 125   nReturned = 125
  user_id + created_at 范围        stage = FETCH / IXSCAN  docsExamined = 70    nReturned = 70
  只有 created_at（跳过最左列）    stage = COLLSCAN        docsExamined = 612   nReturned = 100
```

### 索引失效的两种常见写法

> 摘自 `./code/MongoDB 基础/src/09-index.js`（运行：`npm run index`）

```javascript
// ① 正则：/^前缀/ 能按范围收敛，/包含/ 要扫全索引键（看 keysExamined，不是 docsExamined）
await users.find({ username: /^张/ })   // keysExamined ≈ 命中数
await users.find({ username: /三/ })    // 全部索引键扫一遍——集合越大越亏

// ② 函数套在索引列上（$expr + $year，等价 SQL 的 year(created_at) = 2024）
await orders.find({ $expr: { $eq: [{ $year: '$created_at' }, 2024] } })  // COLLSCAN
// ✅ 正确写法：改写成范围条件
await orders.find({ created_at: { $gte: new Date('2024-09-01'), $lt: new Date('2024-10-01') } })  // IXSCAN
```

```txt
=== 6. $expr + $year 套在索引列上（等价 SQL 的 year(created_at)）===
  created_at 上套 $year   stage = COLLSCAN  docsExamined = 612  nReturned = 606
  created_at 范围条件      stage = FETCH/IXSCAN  docsExamined = 55  nReturned = 55
```

顺带一句**覆盖索引**：projection 只取索引里的列（`{ user_id: 1, created_at: 1, _id: 0 }`）时不用回表，实测 `stage = PROJECTION_COVERED`、`docsExamined = 0`——只查两列的统计/导出查询可以直接吃到。

## 查询优化

### explain 的三个关键数字

> 摘自 `./code/MongoDB 基础/src/10-explain.js`（运行：`npm run explain`）

```javascript
const plan = await orders.find({ user_id: uids[0] }).explain('executionStats')
// plan.queryPlanner.winningPlan.stage           → IXSCAN 走索引 / COLLSCAN 全集合扫描
// plan.executionStats.totalDocsExamined         → 扫描的文档数，越小越好
// plan.executionStats.nReturned                 → 返回的文档数
// plan.executionStats.executionTimeMillis       → 执行时间
```

```txt
=== 1. explain("executionStats")：一条查询的执行计划 ===
  winningPlan.stage                  = FETCH （IXSCAN = 走了索引，COLLSCAN = 全集合扫描）
  executionStats.totalDocsExamined   = 125 （扫描的文档数，越小越好）
  executionStats.nReturned           = 125 （返回的文档数）
  executionStats.executionTimeMillis = 0 ms（执行时间）
```

判断标准：**`docsExamined >> nReturned`，说明扫了远多于需要的文档**，该补索引或改写法。注意 `executionStats` 是真跑一遍查询统计出来的，线上别对大集合随手 explain。

### 补索引的前后对比

> 摘自 `./code/MongoDB 基础/src/10-explain.js`（运行：`npm run explain`）

```javascript
await show('user_id 等值（复合索引最左列）', orders.find({ user_id: uids[0] }))
await show('status 等值（orders 无此索引）', orders.find({ status: 1 }))   // COLLSCAN
await orders.createIndex({ status: 1 })                                    // 补索引
await show('status 等值（补索引后）', orders.find({ status: 1 }))          // IXSCAN
await orders.dropIndex('status_1')                                         // 演示完删掉
```

```txt
=== 2. 有索引 vs 无索引 ===
  status 等值（orders 无此索引）       stage = COLLSCAN  docsExamined = 612  nReturned = 212
=== 3. 给 status 补个索引，前后对比 ===
  status 等值（补索引后）              stage = FETCH/IXSCAN  docsExamined = 212  nReturned = 212
```

同一条件从 612 次扫描降到 212 次——`docsExamined` 贴着 `nReturned` 走，就是索引该有的样子。

### 慢查询排查顺序

1. `explain` 看 `stage`：`COLLSCAN` 就考虑补索引；`IXSCAN` 但 `docsExamined` 仍很高，看是不是索引区分度太低（如 status 只有 1/2 两个值）
2. 对比 `docsExamined` 与 `nReturned`：差距大 = 大量无效扫描
3. 按「真实查询」建索引（等值列在前、范围列在后），别按想象建——每个索引都拖慢写入
4. 查询本身改写法：函数套索引列、正则包含匹配这类，见上文「索引失效」

## 聚合管道

聚合管道（Aggregation Pipeline）是 MongoDB 的数据处理工具，**对标 MySQL 的 GROUP BY + JOIN + 子查询**：把每一步写成一个阶段，文档按顺序流过去。

### 用户消费排行（$match → $group → $sort → $limit）

> 摘自 `./code/MongoDB 基础/src/11-aggregate.js`（运行：`npm run aggregate`，基于 init 的 12 笔订单）

```javascript
const topBuyers = await orders.aggregate([
    { $match: { status: 1 } },          // 过滤：对标 WHERE status = 1
    { $group: {                         // 分组聚合：对标 GROUP BY user_id
        _id: '$user_id',
        totalAmount: { $sum: '$amount' },   // 对标 SUM(amount)
        orderCount: { $sum: 1 }             // 对标 COUNT(*)
    }},
    { $sort: { totalAmount: -1 } },     // 对标 ORDER BY totalAmount DESC
    { $limit: 10 }
]).toArray()
```

阶段顺序很关键：**`$match` 越靠前，后面要处理的数据越少**（先吃索引过滤，再分组）；`$group` 之后字段只剩分组键和聚合结果，要用的字段得在这一步之前取。

### $lookup：关联用户信息（文档库里的 LEFT JOIN）

> 摘自 `./code/MongoDB 基础/src/11-aggregate.js`（运行：`npm run aggregate`）

```javascript
const spent = await orders.aggregate([
    { $match: { status: 1 } },
    { $group: { _id: '$user_id', totalSpent: { $sum: '$amount' } } },
    { $lookup: {                       // 对标 LEFT JOIN users ON orders.user_id = users._id
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user'
    }},
    { $unwind: '$user' },              // $lookup 结果是数组（0~N 条），$unwind 摊平成对象
    { $project: { _id: 0, username: '$user.username', totalSpent: 1 } }
]).toArray()
```

实测输出（`npm run aggregate`）：

```txt
=== 2. $lookup + $unwind：把 user_id 换成用户名 ===
   王五 累计消费 1929
   张三 累计消费 1647.4
   李四 累计消费 1708.9
=== 3. 按月统计订单总额（$month）===
   1 月 → 总额 1078.8 ， 4 笔
   2 月 → 总额 1558 ， 4 笔
   3 月 → 总额 2648.5 ， 4 笔
```

`$unwind` 把 `$lookup` 产生的数组摊平：`$lookup` 后 `user` 是数组，`$unwind` 后才是对象；不摊平也能用 `user.0.username` 点号路径取第一个元素。按月分组用 `$month: '$created_at'` 取月份，注意**函数套在字段上吃不到索引**（见上文索引失效），聚合里无所谓（`$group` 本来就全量过），普通 `find` 里要改写成范围条件。

## 事务

多文档事务把「改多个文档」绑成一笔：中间任一步失败，整体回滚。典型场景就是**下单：扣库存 + 建订单**，两个文档必须同生共死。

> 摘自 `./code/MongoDB 基础/src/12-transaction.js`（运行：`npm run tx`；基于 init 的「无线蓝牙耳机」stock=100）

```javascript
async function buy(client, db, user_id, productId, amount, failOnCreate = false) {
    const session = client.startSession()
    try {
        session.startTransaction()
        // 扣减库存：每一步都带 { session }，漏传的语句不在事务里，等于白开
        await db.collection('products').updateOne(
            { _id: productId },
            { $inc: { stock: -1 } },
            { session }
        )
        if (failOnCreate) throw new Error('建订单失败（模拟）')   // 模拟建订单一步挂了
        await db.collection('orders').insertOne(
            { user_id, product_id: productId, amount, status: 1, created_at: new Date() },
            { session }
        )
        await session.commitTransaction()
    } catch (err) {
        await session.abortTransaction()   // 任一步抛错整体回滚
    } finally {
        await session.endSession()
    }
}
```

实测输出（`npm run tx`）：

```txt
=== 初始状态 ===
  「 无线蓝牙耳机 」库存 = 100 ，订单数 = 12
=== 分支一：正常下单（应 commit）===
  结果 = commit
  库存 = 99 ，订单数 = 13 （扣了 1、多了一笔）
=== 分支二：建订单一步挂掉（应 rollback）===
  结果 = rollback：建订单失败（模拟）：参数校验没过
  库存 = 99 （没被多扣 1）
  订单数 = 13 （没多出一条脏订单）
```

三个使用要点：

- **服务必须副本集模式**（本篇环境准备起的就是单节点副本集），standalone 的 mongod 在 `startTransaction` 一步直接报错——那是环境限制，不是写法错
- **事务里的每一步都要带 `{ session }`**——漏传的语句不在事务里，回滚不覆盖它
- MongoDB 4.0+ 才支持多文档事务，且性能开销比 MySQL 大；单文档的原子性天生就有（一个 `updateOne` 带 `$inc` 就是原子的），**能用单文档原子操作解决的，别上事务**

Mongoose + koa2 的工程化用法（Schema/Model、分层、事务注入）见[《MongoDB 操作》](./MongoDB%20操作)。
