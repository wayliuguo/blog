// 配置的唯一出口：process.env 只在这里读一次，业务代码只认 ConfigService
export default () => ({
  app: {
    port: Number(process.env.PORT ?? 3000),
    env: process.env.NODE_ENV ?? 'development',
  },
  database: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? 'root',
    database: process.env.DB_NAME ?? 'mysql_demo',
    synchronize: false, // 表结构一律走迁移，开发也不自动改表
    migrationsRun: process.env.DB_MIGRATIONS_RUN !== 'false',
  },
  redis: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: Number(process.env.REDIS_DB ?? 0),
    keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'demo:',
  },
  cache: {
    ttl: Number(process.env.CACHE_TTL ?? 60),
  },
});
