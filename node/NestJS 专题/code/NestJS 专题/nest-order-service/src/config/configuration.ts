// 配置的唯一出口：process.env 只在这里读一次，业务代码只认 ConfigService
export default () => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
  },
  database: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3307),
    username: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    // 订单域独占一个库：服务之间的数据不共享，跨服务只能走接口
    database: process.env.DB_NAME ?? 'nest_orders',
    synchronize: false, // 表结构一律走迁移，开发也不自动改表
    migrationsRun: true, // 启动时自动执行未运行的迁移
    logging: (process.env.DB_LOGGING ?? 'true') === 'true',
    maxQueryExecutionTime: Number(process.env.DB_SLOW_MS ?? 1000),
  },
  redis: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6380),
  },
  micro: {
    tcpPort: Number(process.env.TCP_PORT ?? 4001),
    inventoryGrpcUrl: process.env.INVENTORY_GRPC_URL ?? '127.0.0.1:50051',
    rmqUrl: process.env.RMQ_URL ?? 'amqp://127.0.0.1:5673',
    rmqQueue: process.env.RMQ_QUEUE ?? 'orders-queue',
  },
  queue: {
    prefix: process.env.BULL_PREFIX ?? 'bull:topics',
  },
});
