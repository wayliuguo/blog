// 配置的唯一出口：process.env 只在这里读一次，业务代码只认 ConfigService
// 库存服务独占 nest_inventory 库——数据所有权是服务边界的一部分
export default () => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
  },
  database: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3307),
    username: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME ?? 'nest_inventory',
    synchronize: false, // 表结构一律走迁移，开发也不自动改表
    migrationsRun: true, // 启动时自动执行未运行的迁移
    logging: (process.env.DB_LOGGING ?? 'true') === 'true', // SQL 日志：开发开、生产 .env 置 false
    maxQueryExecutionTime: Number(process.env.DB_SLOW_MS ?? 1000), // 超过 1s 的查询额外告警
  },
  micro: {
    tcpPort: Number(process.env.TCP_PORT ?? 50052),
    grpcUrl: process.env.GRPC_URL ?? '127.0.0.1:50051',
  },
});
