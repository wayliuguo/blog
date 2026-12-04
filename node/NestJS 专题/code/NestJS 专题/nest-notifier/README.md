# nest-notifier

《NestJS 专题》的独立通知微服务，只做消费、不对外提供 HTTP：

| 入口 | 传输器 | 消费内容 |
| --- | --- | --- |
| `src/main.ts` | RabbitMQ | 队列 `orders-queue` 的 `order.paid` 事件，写一条记录到 Redis |
| `src/kafka-main.ts` | Kafka | topic `order-events`，演示分区与消费者组（对照链路） |

两个入口必须分进程启动：Kafka 的 `ServerKafka` 会订阅应用内全部 handler，混在一个进程里会把 RMQ 的 `order.paid` 也当成 Kafka topic 订阅。

## 安装

```bash
pnpm install
```

依赖的 RabbitMQ（`:5673`）、Redis（`:6380`）、Kafka（`:9093`）容器见 `nest-gateway/README.md` 的环境准备。

## 启动

```bash
pnpm start              # RMQ 消费者：nest start，自动编译
pnpm start:kafka:dev    # 另一个终端：Kafka 消费者开发模式
```

热重载用 `pnpm start:dev`，部署用 `pnpm build && pnpm start:prod`。

## 测试

```bash
pnpm test        # 控制器单测（mock Redis）
pnpm test:e2e    # AppModule 可编译冒烟测试
```
