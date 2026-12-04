# nest-order-service

《NestJS 专题》订单域微服务：**纯微服务，没有 HTTP 端口**——`NestFactory.create()` 之后不调用 `listen()`，只挂 TCP :4001，外部流量一律从 `nest-gateway` 进来。

- 数据库：`nest_orders`（`orders` + `order_logs`，同库两表事务）
- 下游：库存经 gRPC :50051 调 `nest-inventory-service` 预占 / 释放
- 事件：支付成功 `emit('order.paid')` 到 RabbitMQ `orders-queue`，由 `nest-notifier` 消费
- 本地能力：Redis 分布式锁（下单互斥）、cache-manager 订单详情缓存、BullMQ 延迟发货队列、@nestjs/schedule 定时兜底

```
src/
├─ main.ts                 # 纯微服务入口：显式 init() 后挂 TCP（漏 init() 定时任务不跑）
├─ config/configuration.ts # database 指向 nest_orders
├─ database/               # TypeORM 连接 + orders / order_logs 迁移
├─ clients/                # gRPC 库存客户端 + RabbitMQ 事件客户端
└─ modules/
   ├─ orders/              # 订单实体、状态流水、下单/支付/发货
   ├─ redis/               # ioredis 单例（分布式锁）
   ├─ cache/               # @nestjs/cache-manager + Keyv-Redis
   ├─ queue/               # BullMQ 发货队列
   ├─ schedule/            # Cron / Interval / Timeout
   └─ stats/               # TCP 微服务处理端
```

## 启动

先建库（`docker exec -it nest-topics-mysql mysql -uroot -proot -e "CREATE DATABASE IF NOT EXISTS nest_orders"`），再开发模式启动：

```bash
npm install
npm run start           # nest start：自动编译 + migrationsRun 建表（orders / order_logs）
```

改代码用 `npm run start:dev`（热重载）；部署用 `npm run build && npm run start:prod`。`npm run migration:run` 读 `dist/database/data-source.js`，只在手动补跑迁移时才需要，且必须先 build。

```
nest-order-service: TCP :4001 | DB nest_orders | 库存经 gRPC 调 nest-inventory-service | order.paid → RabbitMQ
```

先起 `nest-inventory-service`（gRPC :50051）再起本服务，否则下单时的库存预占连不上。

## 消息 pattern

| pattern | 说明 |
| --- | --- |
| `orders.create` | 下单：Redis 锁 → gRPC 预占 → 同库两表事务，失败补偿释放库存 |
| `orders.createQueryRunner` | 同一套业务的 QueryRunner 手动事务版 |
| `orders.list` / `orders.findOne` / `orders.logs` | 查询 |
| `orders.pay` / `orders.ship` | 支付（发事件 + 删缓存）/ 发货（BullMQ 延迟任务） |
| `cache.slowReport` / `cache.delReport` | 缓存演示 |
| `schedule.lastRuns` | 定时任务最近执行时间 |
| `stats.orders` | 订单状态聚合 |

## 错误约定

服务内一律抛 `BizError`（`RpcException` 子类，携带 `{status, message}`），网关的 `toHttp()` 再还原成同 status/message 的 HTTP 异常。直接抛 `NotFoundException` 之类的 `HttpException` 会被 TCP 传输压成 `Internal server error`，语义全丢。
