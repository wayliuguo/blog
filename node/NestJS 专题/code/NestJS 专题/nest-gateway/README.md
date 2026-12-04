# nest-gateway

《NestJS 专题》配套工程的唯一对外入口：HTTP/WS :3001，把请求转发给下游纯微服务，自己**不连数据库**。

```
客户端 ── HTTP / WS ──▶ nest-gateway :3001
                          helmet · CORS · 限流 · JWT · DTO 校验 · 统一响应体
        ┌─────────────────┼──────────────────────┐
        │ TCP :4001       │ TCP :50052           │ gRPC :50051
        ▼                 ▼                      ▼
  nest-order-service   nest-inventory-service   nest-inventory-service
  orders / order_logs  products                 库存预占 / 释放 / 低库存
```

本地模块只有四类：鉴权（`modules/auth`）、限流（`modules/throttle`）、WebSocket 连接管理（`modules/gateway`）、Kafka 生产者（`modules/kafka`，对照链路），其余按业务域拆成 `modules/orders`、`modules/products`、`modules/cache`、`modules/schedule` 四个转发模块；Redis（`modules/redis`）用来演示五种结构与分布式锁。

## 环境准备（Docker，端口避开常用 demo 容器）

```bash
docker run -d --name nest-topics-mysql -p 3307:3306 \
  -e MYSQL_ROOT_PASSWORD=root mysql:8.0
docker run -d --name nest-topics-redis -p 6380:6379 redis:alpine
docker run -d --name nest-topics-rabbitmq -p 5673:5672 -p 15673:15672 \
  rabbitmq:3.13-management-alpine
docker run -d --name nest-topics-kafka -p 9093:9093 \
  -e KAFKA_NODE_ID=1 -e KAFKA_PROCESS_ROLES=broker,controller \
  -e KAFKA_LISTENERS=PLAINTEXT://:9093,CONTROLLER://:9094 \
  -e KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://127.0.0.1:9093 \
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT \
  -e KAFKA_CONTROLLER_QUORUM_VOTERS=1@localhost:9094 \
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 \
  -e KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0 \
  -e KAFKA_AUTO_CREATE_TOPICS_ENABLE=false \
  apache/kafka:3.9.0
```

Kafka 需要先建 topic（关了自动建 topic，3 分区就是并行度上限）：

```bash
docker exec nest-topics-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server \
  127.0.0.1:9093 --create --topic order-events --partitions 3 --replication-factor 1
```

MySQL 里有两个业务库，一个服务一个库（数据所有权边界，不跨库 join）：`nest_orders`（订单服务）、`nest_inventory`（库存服务）。建库与各服务的迁移见对应工程的 README。

## 启动

按依赖顺序，四个工程各起一个进程（开发模式，`nest start` 自己会编译）：

```bash
# 1. 库存服务：TCP :50052 + gRPC :50051
cd ../nest-inventory-service && pnpm install && pnpm start

# 2. 订单服务：TCP :4001
cd ../nest-order-service && pnpm install && pnpm start

# 3. 通知服务：只消费 RabbitMQ 的 orders-queue
cd ../nest-notifier && pnpm install && pnpm start

# 3b. Kafka 消费者（另开一个终端）：消费 topic order-events，必须与 RMQ 消费者分进程
cd ../nest-notifier && pnpm start:kafka:dev

# 4. 网关：HTTP/WS :3001
cd ../nest-gateway && pnpm install && pnpm start
```

两个业务服务开了 `migrationsRun: true`，首次启动自动建表 + 灌种子数据，不用单独跑迁移。热重载用 `pnpm start:dev`；部署才用 `pnpm build && pnpm start:prod`。

网关启动日志会报出下游拓扑：

```
nest-gateway: HTTP/WS http://localhost:3001 → orders tcp:4001 | products tcp:50052 | inventory grpc:127.0.0.1:50051
```

> `src/main.ts` 的第一行必须是 `@nestjs/core`：`@nestjs/microservices` 与 `@nestjs/websockets` 存在循环依赖，顺序错了 WebSocket 网关会静默挂载失败（`/socket.io` 一直 404）。

## 接口速览

| 专题 | 接口 |
| --- | --- |
| 数据库 | `GET /products`、`POST /orders`（跨服务预占 + 同库两表事务） |
| Redis | `GET /redis/{string,hash,list,set,zset}`、`POST /redis/lock`（网关本地） |
| 缓存 | `GET /cache/slow-report`（首查 2s / 命中后 ms 级） |
| 限流 | `GET /throttle/demo`（每分钟 2 次，第 3 次 429，网关本地） |
| WebSocket | `test/ws-test.mjs` 订阅订单房间（长连接握在网关） |
| 微服务(TCP) | `GET /orders/stats`、`GET /products` |
| gRPC | `GET /orders/inventory/:productId` |
| RabbitMQ | 支付触发订单服务 `emit('order.paid')` → 独立消费者 nest-notifier |
| Kafka | `POST /kafka/events/1?count=3` → `GET /kafka/events`（消费者是 nest-notifier 的 kafka-main 进程） |
| BullMQ | `POST /orders/:id/ship`（支持 `?delayMs=`） |
| 任务调度 | `GET /schedule/last-runs` + 订单服务 console |
| 安全 | helmet 安全头 + CORS |
| 认证 | `POST /auth/login` → `POST /auth/refresh` → `GET /auth/me`（网关本地） |
| 权限 | `GET /auth/admin`（admin 200 / user 403 / 无 token 401） |

> Kafka 链路是对照实验：业务主流程（支付事件）仍走 RabbitMQ，Kafka 只用来演示 key 决定分区、分区内 offset 有序、消费者组瓜分与换组回放。
