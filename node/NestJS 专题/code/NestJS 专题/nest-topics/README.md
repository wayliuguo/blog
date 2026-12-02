# nest-topics

《NestJS 专题》配套工程：一个「订单」域串起数据库 / Redis / 缓存 / 限流 / WebSocket / 微服务 / gRPC / RabbitMQ / 消息队列 / 定时任务 / 安全 / 双 Token 认证 12 个专题。

## 环境准备（Docker，端口避开常用 demo 容器）

```bash
docker run -d --name nest-topics-mysql -p 3307:3306 \
  -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=nest_topics mysql:8.0
docker run -d --name nest-topics-redis -p 6380:6379 redis:alpine
docker run -d --name nest-topics-rabbitmq -p 5673:5672 -p 15673:15672 \
  rabbitmq:3.13-management-alpine
```

## 启动

```bash
pnpm install
npm run migration:run   # 建表 + 种子数据（启动时也会自动执行）
npm run start           # HTTP :3001 + TCP :4001 + gRPC :50051 + RMQ（混合应用）
```

## 接口速览

| 专题 | 接口 |
| --- | --- |
| 数据库 | `GET /products`、`POST /orders`（事务+悲观锁） |
| Redis | `GET /redis/{string,hash,list,set,zset}`、`POST /redis/lock` |
| 缓存 | `GET /cache/slow-report`（首查 2s / 命中后 ms 级） |
| 限流 | `GET /throttle/demo`（每分钟 2 次，第 3 次 429） |
| WebSocket | `test/ws-test.mjs` 订阅订单房间 |
| 微服务(TCP) | `GET /orders/stats` |
| gRPC | `GET /orders/inventory/:productId` |
| RabbitMQ | `POST /notifications` 发布 → `GET /notifications` 验证消费 |
| 消息队列 | `POST /orders/:id/ship`（BullMQ，支持 `?delayMs=`） |
| 定时任务 | `GET /schedule/last-runs` + 服务端 console |
| 认证 | `POST /auth/login` → `POST /auth/refresh` → `GET /auth/me` |
