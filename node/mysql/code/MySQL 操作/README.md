# MySQL 操作（Express + TypeORM）

《MySQL 操作》篇配套示范工程。数据库复用《进阶篇》建好的 `mysql_demo` 库（Docker 容器 `mysql-demo`），**不使用 synchronize 建表**（`synchronize: false`），表结构变更一律走 typeorm 迁移。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:3000
```

`.env` 配置（见 `.env.example`）：DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME / PORT。

## 分层结构（由外到内）

```
src/
├── server.ts               # 入口：先 dataSource.initialize() 再 listen，失败即退出
├── app.ts                  # Express 组装：json → routes → 404 → errorHandler（顺序有讲究）
├── config/env.ts           # 环境变量集中读取（dotenv 只在这里执行一次）
├── routes/                 # 薄层：HTTP 动词/路径 → controller 方法，一行一个映射
├── controller/             # 解析请求参数 → 调 service → 组装响应与状态码，不写业务
├── service/                # 业务逻辑、Repository 操作、事务编排
├── middleware/errorHandler # HttpError→对应状态码；MySQL 重复键→409；未知→500
├── entity/                 # TypeORM 实体：5 个业务实体 + DemoNote（迁移演示用）
├── data-source.ts          # AppDataSource：连接池、synchronize=false、迁移注册，兼供 CLI 使用
└── migration/              # 示例迁移（建/删 demo_notes 表，generate 产物经人工裁剪）
```

## 接口清单

| 接口 | 方法 | 演示知识点 | curl 示例与预期 |
| --- | --- | --- | --- |
| `/users` | GET | find 列表 | `curl http://127.0.0.1:3000/users` → 返回 5 行 |
| `/users/:id` | GET | findOneBy + 404 | `curl .../users/1` → 张三；`.../users/99` → 404 |
| `/users` | POST | insert + 唯一键 409 | `curl -X POST .../users -H "Content-Type: application/json" -d '{"username":"张小三","email":"zhangsan@example.com"}'` → 409 |
| `/users/:id` | PUT | update 白名单 | `curl -X PUT .../users/1 -d '{"balance":888.88}'` → 返回整行，余额 `"888.88"` |
| `/users/:id` | DELETE | delete affected | `curl -X DELETE .../users/99` → 404（affected 为空） |
| `/users/:id/orders` | GET | relations 预加载 | `curl .../users/1/orders` → 张三 + 5 笔订单，一次 JOIN |
| `/orders?withUser=1` | GET | N+1 解法 | `curl ".../orders?withUser=1"` → 12 行订单带 username，一条 LEFT JOIN |
| `/orders` | POST | 事务 + 回滚 | `-d '{"userId":1,"amount":100}'` → 201（orderId、remainingBalance `"900.00"`、balanceLogId）；`{"userId":5,"amount":10}` → 400 余额不足 |
| `/orders/report` | GET | QueryBuilder 聚合 | `curl .../orders/report` → 王五 3 笔/1929.00 → 张三 6 笔/1747.40 → 李四 4 笔/1708.90 |
| `/products` | GET | find 列表 | `curl .../products` → 商品列表 |
| `/products/:id/stock` | PUT | 乐观锁 CAS | `-d '{"delta":5}'` → `{"id":1,"stock":105,"version":2,"attempts":1}`；`{"delta":-1000}` → 400 库存不足 |

## 教学要点速查

- **分层**：routes 薄层 → controller 参数/状态码 → service 业务 → entity/repository 数据。
- **事务回滚**：`service/order.service.ts` 的 `createOrderWithTransaction`——`dataSource.transaction` 回调里抛错（含余额不足的业务错）即 ROLLBACK，五步要么全成要么全无。
- **乐观锁**：`service/product.service.ts` 的 `updateStock`——`UPDATE ... WHERE id=? AND version=?`，`affected=0` 说明版本被并发修改，拿新快照重试（最多 3 次），耗尽返回 409。
- **N+1 问题**：`GET /orders?withUser=1` 用 `relations` 一条 LEFT JOIN 替代"先查列表再逐条查关联"的 N+1 次往返。
- **decimal 处理**：MySQL decimal 在驱动层返回字符串（`balance: string`），写入前 `toFixed(2)`，避免浮点精度问题。

## 迁移（typeorm CLI）

```bash
npm run migration:generate -- src/migration/ChangeName  # 对比实体与库结构，自动生成迁移文件
npm run migration:run                                   # 执行未跑的迁移（建 demo_notes 表）
npm run migration:revert                                # 回滚最近一次迁移（删 demo_notes 表）
```

Windows 下用 `typeorm-ts-node-commonjs` 直接跑 TS 配置（`-d src/data-source.ts`），无需先编译。generate 的原始产物会列出业务表与实体的全部差异（DROP 索引/改列定义/加外键），**必须人工审查裁剪后再 run**。
