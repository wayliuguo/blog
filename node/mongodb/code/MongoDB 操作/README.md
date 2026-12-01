# MongoDB 操作

《Node.js 后端知识体系》「MongoDB 操作」篇的配套代码。

一句话定位：**koa2 + Mongoose 的分层示范工程**——路由/控制器/服务/模型各司其职，把 Schema 校验、populate 关联、下单事务、聚合报表这些工程化用法落成能跑的 HTTP 接口。

数据直接复用《MongoDB 基础》的 init 演示数据（users / products / orders，与 mysql_demo 同一套设计），先在 `code/MongoDB 基础` 跑一次 `npm run init` 再启动本工程。

---

## 环境要求

- Node.js 18+
- MongoDB（副本集模式，下单事务需要；环境准备见《MongoDB 基础》篇首）

---

## 3 步跑起来

```bash
# ① 初始化演示数据（在 code/MongoDB 基础 目录下）
npm run init

# ② 配置并安装依赖（在 code/MongoDB 操作 目录下）
cp .env.example .env      # MONGO_URI / PORT(默认 3001)
npm install

# ③ 启动
npm run dev               # 先连库成功再监听端口，失败直接退出
```

---

## 接口清单

| 方法 | 路径 | 说明 | 演示点 |
| --- | --- | --- | --- |
| GET | `/health` | 健康检查 | `mongoose.connection.readyState` 状态位 |
| GET | `/users` | 用户列表（`?status=1&limit=3&after=<_id>`） | `_id` 游标分页 |
| GET | `/users/:id` | 用户详情 | 非法 id → 400，不存在 → 404 |
| POST | `/users` | 创建用户 | required → 422，重复 email → 409（E11000） |
| PUT | `/users/:id` | 更新用户（字段白名单） | 文档实例 `save()` 走校验；白名单外字段忽略 |
| DELETE | `/users/:id` | 删除用户 | `deletedCount = 0` → 404 |
| GET | `/orders` | 订单列表（`?user_id=<id>`） | `populate('user_id')` 关联用户 |
| POST | `/orders` | 下单（body: `user_id / product_id / quantity`） | 事务：扣库存 + 建订单；库存不足 → 409 |
| GET | `/orders/report/monthly` | 月度消费报表 | 聚合管道 `$group + $month` |

---

## 分层结构

```
HTTP 请求
   │
   ▼
routes/           # 薄层：HTTP 动词/路径 → controller 方法，一行一个映射
   │
   ▼
controller/       # 解析请求参数 → 调 service → 组装响应与状态码，不写业务
   │
   ▼
service/          # 业务规则：存在性判定 → 404、字段白名单、事务编排
   │
   ▼
models/ + Mongoose  # Schema ↔ 文档映射；Model 把操作封装成方法调用
   │
   ▼
MongoDB（mongo_demo 库）  # init 既有数据，syncIndexes 不自动改结构
```

| 目录/文件 | 职责 |
| --- | --- |
| `src/config/env.js` | 环境变量集中读取，其他模块一律 import 它 |
| `src/db.js` | `mongoose.connect` 单例、`syncIndexes`、readyState 健康检查 |
| `src/models/` | User / Product / Order 的 Schema 与索引声明 |
| `src/services/` | 业务规则：id 校验、白名单、下单事务、聚合报表 |
| `src/controllers/` | 参数解析与响应组装 |
| `src/routes/` | 一行一个路由映射 |
| `src/middleware/errorHandler.js` | 全局错误翻译：ValidationError→422、E11000→409、CastError→400、兜底 500 |
| `src/app.js` / `src/server.js` | koa 组装（中间件顺序=洋葱层次）/ 入口（先连库后监听） |

---

## 常见问题

**启动即退出（`MongoDB 初始化失败`）**
- MongoDB 没起或不是副本集；事务接口要求副本集模式（见《MongoDB 基础》环境准备）。

**POST /orders 报 409**
- 商品库存不足（或 product_id 不存在）：防超卖把 `stock >= quantity` 写进了更新条件。

**POST /users 报 409 / 422**
- 409 = email 重复（服务端唯一索引 E11000）；422 = 缺 required 字段或 enum 外取值（Mongoose 客户端校验）。

## 预期输出

- `npm run dev`：`[db] MongoDB 连接成功，索引已同步` → `[server] koa 已启动：http://127.0.0.1:3001`。
- `GET /users?limit=3`：返回张三/李四/王五；`after=<上一页末条 _id>` 翻到第二页。
- `GET /users/abc` → 400；`POST /users` 缺 username → 422；重复 email → 409。
- `POST /orders` quantity=2 → 201，库存 100→98、订单 +1；quantity=999 → 409，库存不动。
- `GET /orders/report/monthly`：2024 年 1/2/3 月各 4 笔（1078.8 / 1558 / 2648.5）。
- 实验完想重置数据：回 `code/MongoDB 基础` 跑 `npm run init`。
