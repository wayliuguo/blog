// ioredis 三件事：连接、缓存读写（TTL）、接口限流
// 运行：npm run redis（需要本机 6379 有 Redis，密码 redis123）
const Redis = require('ioredis')

async function main() {
    const redis = new Redis({
        host: '127.0.0.1',
        port: 6379,
        password: 'redis123'
    })

    redis.on('error', err => console.error('Redis 连接错误:', err.message))

    // 1. 缓存读写：SET 带 EX 秒级过期，TTL 查剩余存活时间
    await redis.set('cache:article:1', JSON.stringify({ id: 1, title: 'Express 入门' }), 'EX', 60)
    const hit = await redis.get('cache:article:1')
    const ttl = await redis.ttl('cache:article:1')
    console.log(`缓存命中: ${hit}`)
    console.log(`剩余存活: ${ttl}s`)

    await redis.set('cache:expired', 'x', 'EX', 1)
    await new Promise(r => setTimeout(r, 1100))
    const miss = await redis.get('cache:expired')
    console.log(`过期后读取: ${JSON.stringify(miss)}（null = 未命中，回源数据库）`)

    // 2. Cache Aside：先查缓存，未命中才查"数据库"（这里用 Map 模拟）
    const fakeDB = new Map([['article:2', { id: 2, title: 'Koa 入门' }]])
    async function getArticle(id) {
        const key = `cache:article:${id}`
        const cached = await redis.get(key)
        if (cached) return { source: 'redis', data: JSON.parse(cached) }
        const data = fakeDB.get(`article:${id}`)
        if (!data) return null
        await redis.set(key, JSON.stringify(data), 'EX', 60) // 回填缓存
        return { source: 'db', data }
    }
    const first = await getArticle(2)
    const second = await getArticle(2)
    console.log(`第一次读: source=${first.source} data=${JSON.stringify(first.data)}`)
    console.log(`第二次读: source=${second.source} data=${JSON.stringify(second.data)}（命中回填的缓存）`)

    // 3. 固定窗口限流：INCR 计数 + 第一次 EXPIRE 设窗口，超过阈值拒绝
    async function rateLimit(ip) {
        const key = `rate:${ip}`
        const count = await redis.incr(key)
        if (count === 1) await redis.expire(key, 10) // 只在第一个请求时设窗口
        return { allowed: count <= 5, count }
    }
    const results = []
    for (let i = 0; i < 7; i++) results.push(await rateLimit('1.2.3.4'))
    console.log('限流模拟（阈值 5 次 / 10s）:')
    for (const [i, r] of results.entries()) {
        console.log(`  第 ${i + 1} 次请求 → ${r.allowed ? '放行' : '拒绝(429)'}（窗口内第 ${r.count} 次）`)
    }

    await redis.quit()
}

main().catch(err => {
    console.error(err)
    process.exit(1)
})
