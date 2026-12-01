# MongoDB 基础

《Node.js 后端知识体系》「MongoDB 基础」篇的配套代码。

一句话定位：**刻意不用 ODM**，直接用官方 `mongodb` 驱动，把 CRUD、索引、查询优化、聚合、事务落成能跑、能改的脚本——`mongosh` 里的 `db.users.find()` 在这里就是 `users.find()`，方法同名。

> Mongoose 工程化（Schema/Model、分层、koa2）见《MongoDB 操作》（`code/MongoDB 操作`）。

---

## 环境要求

- Node.js 18+
- MongoDB 6.0+；**`npm run transaction`（多文档事务）要求副本集模式**，单机 standalone 的 mongod 会直接拒绝事务
- 本地推荐用 Docker 起单节点副本集（正文「环境准备」有完整命令与踩坑说明）

---

## 3 步跑起来

第一步：起一个本地 MongoDB（单节点副本集，事务也能跑）

```bash
docker run -d --name mongo-demo -p 27017:27017 mongodb/mongodb-community-server:latest --replSet rs0
docker exec mongo-demo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
```

> `rs.initiate()` 的 members 必须显式写 `host:'localhost:27017'`：不带参数也能初始化成功，但成员 host 会注册成容器主机名，宿主机驱动连过来直接 `ENOTFOUND`。

第二步：配置并安装依赖

```bash
cp .env.example .env       # MONGO_URI=mongodb://127.0.0.1:27017/mongo_demo
npm install
```

第三步：一条命令初始化演示数据，然后挑一个脚本运行

```bash
npm run init               # 建集合 + 索引 + 演示数据（与 mysql_demo 同一套 users/products/orders）
npm run query              # 查询：查询操作符、排序投影、findOne
npm run insert             # 插入：insertOne / insertMany
npm run update             # 更新：$set / $inc / updateMany
npm run delete             # 删除：deleteOne / deleteMany
npm run pagination         # 分页：skip/limit 与 _id 游标
npm run index              # 索引的创建与幂等
npm run unique-index       # 唯一索引 E11000
npm run leftmost           # 复合索引最左前缀 + 覆盖索引
npm run index-fail         # 索引失效的两种写法
npm run explain            # explain 三个关键数字
npm run compare            # 补索引前后对比
npm run aggregate-rank     # 消费排行（$match/$group/$sort）
npm run aggregate-lookup   # $lookup 关联
npm run aggregate-month    # 按月分组
npm run transaction        # 多文档事务（需副本集）
npm run connect            # 连接与集合操作
```

跑偏了随时重跑 `npm run init`，一条命令回到干净状态。

---

## 脚本清单

| 脚本 | 演示什么 | 运行命令 | 你该观察到什么 |
| --- | --- | --- | --- |
| `src/init.js` | 建集合与索引、插入演示数据（幂等，可重跑） | `npm run init` | users 5 / products 5 / orders 12，张三的文档与 MySQL 行对照 |
| `src/connect.js` | 连接、`ping`、`createCollection`/`drop` | `npm run connect` | 集合数先加后减；MongoDB 版本与存储引擎 |
| `src/query.js` | 查询操作符（`$gt`/`$in`/正则）、排序投影、`findOne` 判空 | `npm run query` | 5 人被各类条件过滤 |
| `src/insert.js` | `insertOne` / `insertMany` | `npm run insert` | `insertedId` 是客户端生成的 ObjectId |
| `src/update.js` | `$set` / `$inc` / `updateMany` | `npm run update` | `matchedCount` 与 `modifiedCount` 的语义 |
| `src/delete.js` | `deleteOne` / `deleteMany` | `npm run delete` | demo 用户自插自删；`deletedCount` 判存在 |
| `src/pagination.js` | skip/limit 与 `_id` 游标两种分页 | `npm run pagination` | 两种分页金额列表一致错开 |
| `src/index.js` | 索引现状、`createIndex` 幂等 | `npm run index` | init 建好的两个索引；重复建不报错 |
| `src/unique-index.js` | 唯一索引 E11000 | `npm run unique-index` | 重复 email 被 `code=11000` 拦下 |
| `src/leftmost.js` | 复合索引最左前缀、覆盖索引 | `npm run leftmost` | `IXSCAN` 与 `COLLSCAN` 的 explain 数字对照 |
| `src/index-fail.js` | 正则包含匹配、函数套索引列两种失效 | `npm run index-fail` | `keysExamined` 与 `docsExamined` 的差异 |
| `src/explain.js` | `explain('executionStats')` 三个关键数字 | `npm run explain` | `docsExamined` 贴着 `nReturned` 走 |
| `src/compare.js` | 补索引前后对比 | `npm run compare` | 同一条件从 612 次扫描降到 212 次 |
| `src/aggregate-rank.js` | `$match/$group/$sort/$limit` 消费排行 | `npm run aggregate-rank` | 王五 1929 / 李四 1708.9 / 张三 1647.4 |
| `src/aggregate-lookup.js` | `$lookup` + `$unwind` 关联用户 | `npm run aggregate-lookup` | user_id 换成用户名；不 `$unwind` 的点号路径写法 |
| `src/aggregate-month.js` | `$month` 按月分组 | `npm run aggregate-month` | 1/2/3 月各 4 笔 |
| `src/transaction.js` | `startSession`/`startTransaction`/`commit`/`abort` | `npm run transaction` | 分支一 commit（扣 1 多一笔）；分支二 rollback（库存与订单数都不动） |

`src/lib.js` 是连接与演示工具（连接串走 `.env`，`withDb` 统一开关连接；`seedDemoOrders`/`probe` 供索引与优化脚本共用），不单独运行。

---

## 集合结构说明

数据与《MySQL 进阶》`mysql_demo` 库的 users / products / orders 一一对应（字段名沿用 snake_case，方便两篇对照）；MySQL 的自增主键在 MongoDB 里换成 `_id`（ObjectId），外键整数换成 ObjectId 引用。

### users（用户集合）

| 字段 | 类型 | 说明 | 索引 |
| --- | --- | --- | --- |
| `_id` | ObjectId | 主键，驱动客户端生成 | `_id_` |
| email | string | 登录账号，全局唯一 | **`email_1 (unique)`**（对应 MySQL 的 `UNIQUE KEY uq_email`） |
| username | string | 昵称 | - |
| phone | string | 手机号 | - |
| age | int | 年龄 | - |
| status | int | 1 正常 / 2 冻结 / 3 注销 | -（低区分度，刻意不建单列索引） |
| balance | double | 账户余额 | - |
| created_at | date | 注册时间 | - |

### orders（订单集合）

| 字段 | 类型 | 说明 | 索引 |
| --- | --- | --- | --- |
| `_id` | ObjectId | 主键 | `_id_` |
| user_id | ObjectId | 下单用户（引用 users._id） | **`user_id_1_created_at_-1`**（对应 MySQL 的 `KEY idx_user_created`：用户订单几乎总是按人+时间） |
| amount | double | 订单金额 | - |
| status | int | 订单状态 | - |
| created_at | date | 下单时间 | 含于上述复合索引 |

### products（商品集合）

`name` / `price` / `stock` 与 mysql_demo 一致；「无线蓝牙耳机」stock=100 是事务扣库存的实验基数。刻意不建二级索引（stock 区分度低且更新频繁）。

---

## 常见问题

**连不上数据库**
- 确认 mongod 已启动、`.env` 的 `MONGO_URI` 正确；`serverSelectionTimeoutMS` 已设 3 秒，连不上会快速报错。
- 报 `ECONNREFUSED`：地址/端口不对或服务没启动。

**事务报错（`npm run transaction`）**
- 多文档事务要求副本集。`startTransaction` 一步报 `IllegalOperation` 之类，基本是 standalone 模式——用上面的 Docker 单节点副本集即可。
- 副本集初始化后 members host 必须是宿主机可达的 `localhost:27017`（见篇首的坑）。

**数据被我跑乱了**
- 所有脚本都尽量自清理；真乱了就 `npm run init`，幂等重置。

## 预期输出

- 前置：MongoDB 已以副本集模式启动；`npm run init` 后 users=5 / products=5 / orders=12。
- `npm run query`：各类条件都能滤出对应人名。
- `npm run aggregate-lookup`：王五 1929 / 李四 1708.9 / 张三 1647.4；`npm run aggregate-month`：1/2/3 月各 4 笔。
- `npm run transaction`：分支一库存 100→99、订单 +1；分支二库存与订单数都不动；结束自动还原。
- 若未连上 MongoDB，脚本报连接错误退出（`fail` 统一出口）。
