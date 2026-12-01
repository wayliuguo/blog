'use strict'

// 键过期：TTL / EXPIRE / PERSIST / SET EX / SET NX EX，集中在 demo:expire:* 临时 key
require('dotenv').config()
const redis = require('./client')

const PREFIX = 'demo:expire:'

async function main() {
    // ===== init 数据里的 TTL：所有业务缓存都该带过期时间 =====
    console.log('\n===== init 数据的 TTL =====')
    console.log('demo:product:1 TTL =', await redis.ttl('demo:product:1'), '秒')
    console.log('demo:profile:1001 TTL =', await redis.ttl('demo:profile:1001'), '秒')

    // ===== EXPIRE / TTL / PERSIST / SET EX 的返回值 =====
    console.log('\n===== EXPIRE / TTL / PERSIST / SET EX =====')
    const k1 = PREFIX + 'a'
    await redis.set(k1, 'hello')
    await redis.expire(k1, 100)
    console.log('EXPIRE 100 后 TTL =', await redis.ttl(k1), '(秒)')

    await redis.persist(k1)
    console.log('PERSIST 后 TTL =', await redis.ttl(k1), '（-1 表示永不过期）')

    const k2 = PREFIX + 'b'
    await redis.set(k2, 'world', 'EX', 200)
    console.log('SET ... EX 200 后 TTL =', await redis.ttl(k2), '(秒)')

    // ===== SET NX EX：不存在才写入，是分布式锁的地基 =====
    console.log('\n===== SET NX EX：原子抢占 =====')
    const lockKey = PREFIX + 'lock'
    const r1 = await redis.set(lockKey, 'token1', 'NX', 'EX', 30)
    const r2 = await redis.set(lockKey, 'token2', 'NX', 'EX', 30)
    console.log('第一次 SET NX EX =', r1, '（OK，抢占成功）')
    console.log('第二次 SET NX EX =', r2, '（null，key 已存在，抢占失败）')
    await redis.del(lockKey)

    // ===== 观察到期：Redis 自己删 key，业务侧不用管 =====
    console.log('\n===== 到期观察（TTL=1s，每 300ms 采样）=====')
    const k3 = PREFIX + 'lazy'
    await redis.set(k3, 'temp', 'EX', 1)
    for (let i = 0; i < 5; i++) {
        await new Promise(r => setTimeout(r, 300))
        console.log('  第', i + 1, '次采样：TTL =', await redis.ttl(k3), '，EXISTS =', await redis.exists(k3))
    }
    console.log('说明：访问时检查（惰性）+ 后台抽样（定期）都由 Redis 负责，应用只需 SET 时带 TTL。')
}

main()
    .then(async () => {
        const keys = await redis.keys(PREFIX + '*')
        if (keys.length) await redis.del(keys)
        console.log('\n已清理临时 key（' + PREFIX + '*）。')
        await redis.quit()
    })
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
