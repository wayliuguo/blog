# MongoDB 基础

《Node.js 后端知识体系》「MongoDB 基础」篇的配套代码。

一句话定位：**刻意不用 ODM**，直接用官方 `mongodb` 驱动，把 CRUD、索引、查询优化、聚合、事务落成能跑、能改的脚本——`mongosh` 里的 `db.users.find()` 在这里就是 `users.find()`，方法同名。

> Mongoose 工程化（Schema/Model、分层、koa2）见《MongoDB 操作》（`code/MongoDB 操作`）。

---

## 环境要求

- Node.js 18+
- MongoDB 6.0+；**`npm run tx`（多文档事务）要求副本集模式**，单机 standalone 的 mongod 会直接拒绝事务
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
npm run crud               # CRUD + 分页
npm run index              # 索引与失效场景
npm run explain            # explain 执行计划
npm run aggregate          # 聚合管道
npm run tx                 # 多文档事务（需副本集）
npm run objectid           # _id/ObjectId 结构（不连库也能跑）
npm run connect            # 连接与集合操作
```

跑偏了随时重跑 `npm run init`，一条命令回到干净状态。

---

## 脚本清单

| 脚本 | 演示什么 | 运行命令 | 你该观察到什么 |
| --- | --- | --- | --- |
| `src/init.js` | 建集合与索引、插入演示数据（幂等，可重跑） | `npm run init` | users 5 / products 5 / orders 12，张三的文档与 MySQL 行对照 |
| `src/01-connect.js` | 连接、`ping`、`createCollection`/`drop` | `npm run connect` | 集合数先加后减；MongoDB 版本与存储引擎 |
| `src/02-crud.js` | 查询操作符、投影、`$set`/`$inc`、删除、两种分页 | `npm run crud` | 5 人被各类条件过滤；demo 用户自插自删；skip 分页 vs `_id` 游标分页 |
| `src/03-objectid.js` | `_id` 的 12 字节结构、时间戳、字符串互转、非法值报错 | `npm run objectid` | 前 4 字节还原出时间戳；`new ObjectId("abc")` 直接抛 `BSONError` |
| `src/09-index.js` | 唯一索引 E11000、最左前缀、正则/函数失效、覆盖索引 | `npm run index` | `IXSCAN` 与 `COLLSCAN` 的 explain 数字逐条对照 |
| `src/10-explain.js` | `explain('executionStats')` 三列读法、补索引前后对比 | `npm run explain` | `docsExamined >> nReturned` 的查询被索引救回来 |
| `src/11-aggregate.js` | `$match/$group/$sort/$limit`、`$lookup`+`$unwind`、`$month` | `npm run aggregate` | 用户消费排行带用户名、按月统计 1/2/3 月各有 4 笔 |
| `src/12-transaction.js` | `startSession`/`startTransaction`/`commit`/`abort` | `npm run tx` | 分支一 commit（扣 1 多一笔）；分支二 rollback（库存与订单数都不动） |

`src/lib.js` 是连接封装（连接串走 `.env`，`withDb` 统一开关连接），被所有脚本共用，不单独运行。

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

**事务报错（`npm run tx`）**
- 多文档事务要求副本集。`startTransaction` 一步报 `IllegalOperation` 之类，基本是 standalone 模式——用上面的 Docker 单节点副本集即可。
- 副本集初始化后 members host 必须是宿主机可达的 `localhost:27017`（见篇首的坑）。

**数据被我跑乱了**
- 所有脚本都尽量自清理；真乱了就 `npm run init`，幂等重置。

## 预期输出

- 前置：MongoDB 已以副本集模式启动；`npm run init` 后 users=5 / products=5 / orders=12。
- `npm run crud`：各类条件都能滤出对应人名；demo 用户插入 3 条又删干净；两种分页金额列表一致错开。
- `npm run aggregate`：张三/李四/王五消费排行（王五 1929 最高）；1/2/3 月各 4 笔。
- `npm run tx`：分支一库存 100→99、订单 +1；分支二库存与订单数都不动；结束自动还原。
- 若未连上 MongoDB，脚本报连接错误退出（`fail` 统一出口）。
