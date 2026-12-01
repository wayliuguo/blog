'use strict'

// 五种数据结构：读 init 写入的固定数据，再演示各类型最常用的写命令
require('dotenv').config()
const redis = require('./client')

const TMP = 'demo:datatypes:'

async function main() {
    // ===== String：商品详情（整体读写的 JSON）=====
    console.log('\n===== String：商品详情 =====')
    const product = JSON.parse(await redis.get('demo:product:1'))
    console.log('GET demo:product:1 =', product)
    console.log('适用：整体读写、结构简单的数据（缓存对象、计数器）。')

    // ===== String：计数器（INCR 原子自增）=====
    console.log('\n===== String：计数器 INCR =====')
    await redis.set(TMP + 'view', 0, 'EX', 60)
    const c1 = await redis.incr(TMP + 'view')
    const c2 = await redis.incrby(TMP + 'view', 5)
    console.log('INCR 后 =', c1, '，INCRBY 5 后 =', c2, '（原子自增，无需先读再写）')

    // ===== Hash：用户资料（字段可单独更新）=====
    console.log('\n===== Hash：用户资料 =====')
    const profile = await redis.hgetall('demo:profile:1001')
    console.log('HGETALL demo:profile:1001 =', profile)
    console.log('适用：字段会被单独更新的对象，如 HSET 只改 city 不必整体覆盖。')

    // ===== List：队列（LPUSH + RPOP = FIFO）=====
    console.log('\n===== List：队列 =====')
    const queue = await redis.lrange('demo:queue:tasks', 0, -1)
    console.log('LRANGE demo:queue:tasks =', queue)
    await redis.lpush(TMP + 'queue', 'task-1', 'task-2')
    console.log('LPUSH 后 RPOP =', await redis.rpop(TMP + 'queue'), '（队头先出）')

    // ===== Set：标签去重 =====
    console.log('\n===== Set：去重 =====')
    const tags = await redis.smembers('demo:tags:node')
    console.log('SMEMBERS demo:tags:node =', tags, '，SCARD =', await redis.scard('demo:tags:node'))
    await redis.sadd(TMP + 'online', 'u1', 'u2', 'u1')
    console.log('重复 SADD 后仍只有', await redis.smembers(TMP + 'online'), '（自动去重）')

    // ===== ZSet：排行榜（按分数排序）=====
    console.log('\n===== ZSet：排行榜 =====')
    const top = await redis.zrevrange('demo:rank:scores', 0, 2, 'WITHSCORES')
    console.log('ZREVRANGE demo:rank:scores Top3 =', top)
    console.log('适用：排行榜、延时队列（score 存执行时间戳）。')
}

main()
    .then(async () => {
        const keys = await redis.keys(TMP + '*')
        if (keys.length) await redis.del(keys)
        console.log('\n已清理临时 key（' + TMP + '*），init 的固定数据保持不变。')
        await redis.quit()
    })
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
