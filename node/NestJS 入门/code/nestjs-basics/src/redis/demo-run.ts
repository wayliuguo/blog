// Redis 模块实跑演示：缓存 TTL / Cache Aside / 限流，全打真实 Redis
// 运行：npm run redis（需要本地 Redis：redis-server 或容器映射 6379，密码 redis123）
import { NestFactory } from '@nestjs/core'
import { RedisModule } from './redis.module'
import { RedisService } from './redis.service'

async function bootstrap() {
    // createApplicationContext：不监听 HTTP，只要容器和依赖注入——适合演示与脚本任务
    const app = await NestFactory.createApplicationContext(
        RedisModule.forRoot({ host: 'localhost', port: 6379, password: 'redis123' }),
        { logger: false }
    )
    const redis = app.get(RedisService)

    console.log('=== 1) 缓存写入与 TTL ===')
    await redis.setCache('demo:user:1', { id: 1, name: '张三' }, 60)
    const ttl = await app.get('REDIS_CLIENT').ttl('demo:user:1')
    console.log(`写入 demo:user:1，TTL = ${ttl}s（60 秒内有效）`)

    console.log('\n=== 2) Cache Aside：第 1 次 miss 回源，第 2 次命中 ===')
    let dbHits = 0
    const loader = async () => {
        dbHits++
        return { id: 2, name: `李四（第 ${dbHits} 次查库）` }
    }
    const first = await redis.getOrLoad('demo:user:2', 60, loader)
    const second = await redis.getOrLoad('demo:user:2', 60, loader)
    console.log(`第 1 次: ${JSON.stringify(first)}   第 2 次: ${JSON.stringify(second)}`)
    console.log(`查库次数 = ${dbHits}（应为 1：第二次命中缓存）`)

    console.log('\n=== 3) 固定窗口限流：窗口 10s 内最多 3 次 ===')
    for (let i = 1; i <= 5; i++) {
        const { allowed, current } = await redis.hitRateLimit('demo:rl', 10, 3)
        console.log(`第 ${i} 次请求 → ${allowed ? '通过' : '拒绝(429)'}（计数 ${current}/3）`)
    }

    for (const key of ['demo:user:1', 'demo:user:2', 'demo:rl']) await redis.del(key)
    await redis.close()
    await app.close()
}

bootstrap()
