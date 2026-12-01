// 配置的唯一出口：所有 process.env 都在这里读一次，转成带类型、可按命名空间取值的嵌套对象
// 业务代码只认 config.get('database.host')，不再直接碰 process.env
export default () => ({
    app: {
        port: Number(process.env.PORT ?? 3000),
        env: process.env.NODE_ENV ?? 'development'
    },
    database: {
        host: process.env.DB_HOST ?? 'localhost',
        port: Number(process.env.DB_PORT ?? 3306),
        username: process.env.DB_USER ?? 'root',
        password: process.env.DB_PASSWORD ?? 'password',
        database: process.env.DB_NAME ?? 'myapp',
        // 生产环境绝不自动同步表结构，改表一律走 Migration
        synchronize: process.env.NODE_ENV !== 'production'
    },
    redis: {
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
        password: process.env.REDIS_PASSWORD || undefined,
        db: Number(process.env.REDIS_DB ?? 0)
    },
    cache: {
        ttl: Number(process.env.CACHE_TTL ?? 60)
    }
})
