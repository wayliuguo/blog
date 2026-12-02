// 配置的唯一出口：process.env 只在这里读一次，业务代码只认 ConfigService
export default () => ({
  app: {
    port: Number(process.env.PORT ?? 3000),
    env: process.env.NODE_ENV ?? 'development',
  },
  cache: {
    ttl: Number(process.env.CACHE_TTL ?? 60),
  },
});
