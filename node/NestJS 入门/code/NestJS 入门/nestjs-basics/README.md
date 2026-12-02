# nestjs-basics

用 Nest CLI（`nest new`，CLI 10.4.x）生成的工程，再用 `nest generate` 补齐模块、控制器、服务、守卫、管道、拦截器、过滤器、中间件和装饰器。**真实连接** `mysql_demo` 与 `redis-demo`，没有内存替身。实体按业务模块归属（`modules/*/entities/`），`database/` 只管连接与迁移。

`nestjs-mini` 是手写框架内核（讲清装饰器 / DI / 请求链内部怎么实现）；本工程是真实 NestJS 应用（讲清业务代码怎么写）。

## 跑起来

```bash
# 1. 起数据库（已有容器可跳过）
docker run -d --name mysql-demo -p 3306:3306 -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=mysql_demo mysql:8.0
docker run -d --name redis-demo -p 6379:6379 redis:alpine

# 2. 建业务表：沿用《MySQL 进阶》篇首环境准备那段 SQL（users/products/orders/...）

# 3. 安装依赖并启动
npm install
npm run start:dev    # nest start --watch
```

`npm start` / `npm run build` / `npm run test:e2e` 都是 Nest CLI 标准脚本；`lifecycle` / `redis` / `scope` 是用 `ts-node` 直跑的独立演示入口。

所有请求都要带 `Authorization: Bearer demo-token`（全局 `AuthGuard`）：

```bash
curl -H "Authorization: Bearer demo-token" http://localhost:3000/users
curl -D - -H "Authorization: Bearer demo-token" http://localhost:3000/users/1
```

## 目录结构

```
src/
├── main.ts                         # 入口：全局管道 / 守卫 / 拦截器 / 过滤器
├── app.module.ts                   # 根模块：ConfigModule + DatabaseModule + RedisModule + 业务模块 + APP_* 全局组件
├── config/
│   ├── configuration.ts            # 唯一读 process.env 的地方
│   └── config.module.ts            # @Global 包装 @nestjs/config
├── database/
│   ├── database.module.ts          # TypeOrmModule.forRootAsync，启动时跑迁移
│   ├── database.options.ts         # autoLoadEntities + 迁移配置，synchronize 恒 false
│   ├── data-source.ts              # TypeORM CLI 用，显式 import 各模块实体
│   └── migrations/                 # 真实迁移：CreateDemoNotes
├── common/                         # 守卫 / 管道 / 拦截器 / 过滤器 / 中间件 / 装饰器
├── modules/
│   ├── users/entities/             # User
│   ├── users/                      # 真实 Repository + Redis Cache Aside
│   ├── orders/entities/            # Order / OrderItem / BalanceLog
│   ├── orders/                     # 事务 + Redis 幂等锁
│   ├── products/entities/          # Product（只做 forFeature 声明）
│   └── notes/entities/             # DemoNote（迁移演示表）
├── shared/
│   ├── cache/                      # 动态模块教学样例（内存实现，业务不依赖）
│   └── redis/                      # ioredis 连接与业务语义封装
└── demo/                           # DI / 生命周期的独立演示
```

## 迁移

`synchronize: false`，表结构只走迁移；运行时用 `autoLoadEntities: true` 只加载各模块 `forFeature` 声明的实体，CLI 的 `data-source.ts` 则显式列出实体类：

```bash
npm run migration:run      # 应用启动时也会自动跑未执行的迁移
npm run migration:revert
npm run migration:generate -- src/database/migrations/AddXxx
```

真实迁移 `CreateDemoNotes1796191606887` 会建一张 `demo_notes` 表，用来验证 run / revert 闭环。

## 实测行为

| 请求 | 结果 |
| --- | --- |
| `GET /`（无 token） | `403 Forbidden resource` |
| `GET /`（带 token） | `200 {"code":0,"data":"Hello, NestJS!","message":"success"}` |
| `GET /users` | `200`，返回 MySQL 里的 users 分页数据，响应头 `X-Cache: MISS/HIT` |
| `GET /users/1` | `200`，真实用户详情；第 2 次请求 `X-Cache: HIT` |
| `GET /users/999` | `404 用户 999 不存在` |
| `GET /users/abc` | `400 ID 必须是正整数`（`ParseIdPipe`） |
| `POST /users` | `201`，字段按 users 表：`username` / `email` / `phone` / `age` / `status` / `balance` |
| `POST /users` 非法字段 | `400 ["property role should not exist"]` |
| `GET /orders` | `200`，真实 orders 表数据 |
| `GET /orders/stats` | `200`，订单数/用户数查库，端口来自配置 |
| `POST /orders` | `200`，幂等键 + Redis 锁 + 事务扣余额/建订单/写流水 |
| `GET /orders/errors/bad-request` | `400 参数错误` |
| `GET /admin/users` | `200`（`@Roles('admin')`） |
| `GET /users/legacy` | `301` |

## 配置

`.env` → `.env.<NODE_ENV>` 覆盖 → `configuration.ts` 归一化 → `ConfigService.get('database.host')`。关键项：`DB_*` 指向 `mysql_demo`，`REDIS_*` 指向 `redis-demo`（密码留空），`REDIS_KEY_PREFIX=demo:`。

`tsconfig.json` 必须开启 `experimentalDecorators` 与 `emitDecoratorMetadata`——后者是 DI 读到 `design:paramtypes` 的前提。
