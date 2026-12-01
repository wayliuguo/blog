'use strict'

// Cache Aside + 穿透/击穿/雪崩：数据字段与 init 的 product 保持一致
require('dotenv').config()
const redis = require('./client')

const PREFIX = 'demo:cache:'

// 模拟一次约 100ms 的数据库查询；真实项目里这里查的是 MySQL
function slowQuery(id) {
    return new Promise(resolve => {
        setTimeout(() => {
            if (id === 1) resolve({ id, name: '无线蓝牙耳机', price: 199, stock: 20 })
            else resolve(null)
        }, 100)
    })
}

async function main() {
    // ===== Cache Aside：先查缓存，miss 查库并回写 =====
    console.log('\n===== Cache Aside：先查缓存，miss 回源并回写 =====')
    async function getProduct(id) {
        const cacheKey = PREFIX + 'product:' + id
        const cached = await redis.get(cacheKey)
        if (cached) return { data: JSON.parse(cached), hit: true }
        const db = await slowQuery(id)
        if (db) await redis.set(cacheKey, JSON.stringify(db), 'EX', 60)
        return { data: db, hit: false }
    }

    const t0 = Date.now()
    const r1 = await getProduct(1)
    const t1 = Date.now()
    const t2 = Date.now()
    const r2 = await getProduct(1)
    const t3 = Date.now()
    console.log('第一次：缓存 miss，查库回写，耗时', t1 - t0, 'ms，数据 =', r1.data)
    console.log('第二次：缓存 hit，耗时', t3 - t2, 'ms，数据 =', r2.data)
    console.log('结论：命中缓存后耗时降低约', ((t1 - t0) / Math.max(t3 - t2, 0.01)).toFixed(0), '倍')

    // ===== 写路径：先写库，再删缓存（懒加载，下次读时回写）=====
    console.log('\n===== 写路径：先写库，再删缓存 =====')
    await redis.del(PREFIX + 'product:1') // 真实项目里先 UPDATE MySQL，再 DEL 这个 key
    console.log('DEL demo:cache:product:1：缓存失效，下次读取会回源重建')
    const r3 = await getProduct(1)
    console.log('再次读取：', r3.hit ? 'hit' : 'miss（已回源重建）', r3.data)

    // ===== 穿透：查询不存在的数据，缓存空值 =====
    console.log('\n===== 穿透防护：缓存空值 =====')
    const missKey = PREFIX + 'product:999'
    const cachedMiss = await redis.get(missKey)
    if (cachedMiss === null) {
        const db = await slowQuery(999)
        if (db === null) {
            await redis.set(missKey, JSON.stringify(null), 'EX', 30)
            console.log('回源为空，缓存空值 30s：GET 得到的是字符串 "null"，不是 null')
        }
    } else {
        console.log('命中缓存空值，直接返回，不再访问数据库')
    }

    // ===== 击穿：热点 key 过期瞬间，互斥锁只放一个请求回源 =====
    console.log('\n===== 击穿防护：SET NX 互斥锁 =====')
    const hotKey = PREFIX + 'hot:1'
    const lockKey = PREFIX + 'lock:hot:1'
    async function getHotWithLock(requester) {
        const cached = await redis.get(hotKey)
        if (cached) {
            console.log(' ', requester, '命中缓存，直接返回')
            return
        }
        const locked = await redis.set(lockKey, requester, 'NX', 'EX', 5)
        if (!locked) {
            console.log(' ', requester, '未抢到锁，等 50ms 重试')
            await new Promise(r => setTimeout(r, 50))
            return getHotWithLock(requester)
        }
        console.log(' ', requester, '抢到锁，查库重建缓存')
        await redis.set(hotKey, JSON.stringify(await slowQuery(1)), 'EX', 60)
        await redis.del(lockKey)
    }
    await getHotWithLock('请求1')
    await getHotWithLock('请求2')

    // ===== 雪崩：TTL 加随机抖动，避免同时过期 =====
    console.log('\n===== 雪崩防护：TTL 随机抖动 =====')
    const baseTTL = 60
    const uniform = []
    const jittered = []
    for (let i = 0; i < 10; i++) {
        uniform.push(baseTTL)
        jittered.push(baseTTL + Math.floor(Math.random() * 60))
    }
    console.log('统一 TTL 分布跨度 =', Math.max(...uniform) - Math.min(...uniform), 's（同一时刻集体过期）')
    console.log('抖动 TTL 分布跨度 =', Math.max(...jittered) - Math.min(...jittered), 's（分散过期）')
}

main()
    .then(async () => {
        const keys = await redis.keys(PREFIX + '*')
        if (keys.length) await redis.del(keys)
        console.log('\n已清理缓存 key，init 的固定数据保持不变。')
        await redis.quit()
    })
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
