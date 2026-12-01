# Redis 操作配套工程

《Redis 操作》配套工程：NestJS 10 + TypeScript + ioredis。演示在真实框架里怎么把 Redis 封装成服务，并用路由 + curl 验证。

## 启动

```bash
cd node/Redis/code/Redis 操作
cp .env.example .env        # 连接参数按需修改
npm install
npm run dev                 # http://localhost:3002
```

数据来自《Redis 基础》篇首的 `npm run init`（`demo:` 前缀、TTL 3600s）。商品库用内存 Map 当替身，避免引入 MySQL 噪音；换成真实数据库时只需改 `products.service.ts`。

## 路由清单

| 路由 | 演示什么 |
| --- | --- |
| `GET /health` | Redis 连通性（PING） |
| `GET /products/:id` | Cache Aside 读：命中直接返回，未命中回源并回写 |
| `PATCH /products/:id` | 先写库、再删缓存；下次 GET 会以新值重建 |
| `POST /orders` | 幂等 + `SET NX EX` 加锁 + Lua 安全释放；`holdMs` 可演示并发锁竞争 |
| `GET /rate-limit-demo` | ZSet 滑动窗口 Guard：10 秒内最多 3 次，超出返回 429 |

## 分层

```text
Controller → Service（业务语义）→ RedisService（唯一摸 Redis 的层）→ ioredis 单例
```

`RedisModule` 用 `@Global()` 导出 `RedisService`；进程退出时由 `onApplicationShutdown` 调用 `quit()` 优雅断开。
