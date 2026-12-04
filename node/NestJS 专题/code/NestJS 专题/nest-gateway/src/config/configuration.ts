// 配置的唯一出口：process.env 只在这里读一次，业务代码只认 ConfigService
// 网关不连数据库，所以这里没有 database 段——数据所有权在各微服务手里
export default () => ({
  app: {
    port: Number(process.env.PORT ?? 3001),
    env: process.env.NODE_ENV ?? 'development',
  },
  redis: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6380),
  },
  micro: {
    // 下游服务的传输器地址：网关是唯一知道这些地址的地方
    orderTcpPort: Number(process.env.ORDER_TCP_PORT ?? 4001),
    productTcpPort: Number(process.env.PRODUCT_TCP_PORT ?? 50052),
    inventoryGrpcUrl: process.env.GRPC_URL ?? '127.0.0.1:50051',
    rmqUrl: process.env.RMQ_URL ?? 'amqp://127.0.0.1:5673',
    rmqQueue: process.env.RMQ_QUEUE ?? 'orders-queue',
  },
  kafka: {
    // 对照实验链路：主业务事件仍走 RabbitMQ，Kafka 只用来演示分区有序与 offset 回放
    brokers: (process.env.KAFKA_BROKERS ?? '127.0.0.1:9093').split(','),
    topic: process.env.KAFKA_TOPIC ?? 'order-events',
    clientId: process.env.KAFKA_CLIENT_ID ?? 'nest-gateway',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? 'topics-demo-secret',
    accessTtl: 60 * 15, // access token 15 分钟
    refreshTtl: 60 * 60 * 24 * 7, // refresh token 7 天
  },
});
