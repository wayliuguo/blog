# nest-inventory-service

《NestJS 专题》库存域微服务：**纯微服务，没有 HTTP 端口**，一个进程同时挂两个传输器——TCP :50052（商品 CRUD）与 gRPC :50051（库存预占 / 释放 / 低库存）。

- 数据库：`nest_inventory`（`products`）
- 上游：`nest-gateway` 直接调用；`nest-order-service` 下单时经 gRPC 预占库存
- 契约：`src/modules/inventory/inventory.proto`（网关与订单服务各持一份副本）

```
src/
├─ main.ts                 # 纯微服务入口：connectMicroservice ×2（TCP + gRPC）
├─ config/configuration.ts # database 指向 nest_inventory
├─ database/               # TypeORM 连接 + products 迁移（含种子数据）
└─ modules/
   ├─ products/            # 商品 CRUD（TCP，@MessagePattern）
   └─ inventory/           # 库存预占/释放/低库存（gRPC，@GrpcMethod）+ proto
```

## 启动

先建库（`docker exec -it nest-topics-mysql mysql -uroot -proot -e "CREATE DATABASE IF NOT EXISTS nest_inventory"`），再开发模式启动：

```bash
npm install
npm run start           # nest start：自动编译 + migrationsRun 建表（products）并灌入种子数据
```

改代码用 `npm run start:dev`（热重载）；部署用 `npm run build && npm run start:prod`。`npm run migration:*` 读 `dist/database/data-source.js`，只在手动补跑/生成迁移时才需要，且必须先 build。

```
nest-inventory-service: TCP :50052 | gRPC :127.0.0.1:50051 | DB nest_inventory
```

种子数据里机械键盘库存故意压到 12（低于巡检阈值 20），用来触发订单服务的低库存巡检。

## 接口

TCP pattern：`products.findAll` / `products.search` / `products.agg` / `products.findOne` / `products.create` / `products.update` / `products.remove`。

gRPC（`InventoryService`）：`GetStock` / `ReserveStock` / `ReleaseStock` / `ListLowStock`。

## 错误约定

- TCP 侧抛 `BizError`（`RpcException` 子类，携带 `{status, message}`），由网关还原成 HTTP 异常。
- gRPC 侧**不走异常分支**：`ReserveStock` 失败返回 `ok=false` + `reason` + `http_status`，`GetStock` 查不到返回 `stock: -1`。gRPC 有自己的 status 模型，HTTP 异常过滤器包不到它。
- 库存扣减在 `inventory.service.ts` 里用悲观锁（`pessimistic_write` → `SELECT ... FOR UPDATE`）事务完成，并发超卖由数据库兜住。
