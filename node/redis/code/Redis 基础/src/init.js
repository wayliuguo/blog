'use strict'

// 统一的造数脚本：先清 demo:*，再写入一篇共用的固定演示数据，可重复执行
require('dotenv').config()
const redis = require('./client')

const TTL = 3600

const PRODUCTS = [
    { id: 1, name: '无线蓝牙耳机', price: 199, stock: 20 },
    { id: 2, name: '机械键盘', price: 399, stock: 10 },
    { id: 3, name: '4K 显示器', price: 1299, stock: 5 }
]
const USERS = [
    { id: 1001, name: '张三', age: 28, city: '深圳' },
    { id: 1002, name: '李四', age: 31, city: '广州' },
    { id: 1003, name: '王五', age: 25, city: '北京' }
]

async function main() {
    // ---------- 1. 清场：删掉所有 demo: 前缀的 key，保证每次 init 结果一致 ----------
    console.log('=== 1. 清场：删除 demo:* ===')
    const oldKeys = await redis.keys('demo:*')
    if (oldKeys.length) {
        await redis.del(oldKeys)
        console.log('  已删除', oldKeys.length, '个旧 key')
    } else {
        console.log('  没有旧 key，跳过')
    }

    // ---------- 2. String：商品详情 / 用户信息 / 计数器 ----------
    console.log('=== 2. String：商品与用户（真实项目里的热点数据）===')
    for (const p of PRODUCTS) {
        const key = `demo:product:${p.id}`
        await redis.set(key, JSON.stringify(p), 'EX', TTL)
        console.log('  SET', key, JSON.stringify(p), 'EX', TTL)
    }
    for (const u of USERS) {
        const key = `demo:user:${u.id}`
        await redis.set(key, JSON.stringify(u), 'EX', TTL)
        console.log('  SET', key, JSON.stringify(u), 'EX', TTL)
    }
    await redis.set('demo:view:product:1', 0, 'EX', TTL)
    console.log('  SET demo:view:product:1 = 0（计数器，EX 3600）')

    // ---------- 3. Hash：用户资料（字段会被单独更新） ----------
    console.log('=== 3. Hash：用户资料 ===')
    const zhang = USERS[0]
    await redis.hset('demo:profile:1001', 'name', zhang.name, 'age', zhang.age, 'city', zhang.city)
    await redis.expire('demo:profile:1001', TTL)
    console.log('  HSET demo:profile:1001 =', await redis.hgetall('demo:profile:1001'), 'EX', TTL)

    // ---------- 4. List / Set / ZSet：队列、去重、排行榜 ----------
    console.log('=== 4. List / Set / ZSet ===')
    await redis.rpush('demo:queue:tasks', 'task-1', 'task-2', 'task-3')
    await redis.expire('demo:queue:tasks', TTL)
    console.log('  RPUSH demo:queue:tasks = [task-1, task-2, task-3]，EX', TTL)

    await redis.sadd('demo:tags:node', 'redis', 'node', 'typescript')
    await redis.expire('demo:tags:node', TTL)
    console.log('  SADD demo:tags:node = [redis, node, typescript]，EX', TTL)

    await redis.zadd('demo:rank:scores', 90, 'playerA', 70, 'playerB', 85, 'playerC')
    await redis.expire('demo:rank:scores', TTL)
    console.log('  ZADD demo:rank:scores = playerA:90 / playerC:85 / playerB:70，EX', TTL)

    // ---------- 5. 抽查，确认造数可复核 ----------
    console.log('=== 5. 抽查 ===')
    console.log('  demo:product:1 =', await redis.get('demo:product:1'))
    console.log('  demo:product:1 TTL =', await redis.ttl('demo:product:1'), '秒')
    console.log('  demo:rank:scores Top3 =', await redis.zrevrange('demo:rank:scores', 0, 2, 'WITHSCORES'))
    console.log('完成：所有演示 key 统一 demo: 前缀、TTL 3600 秒，各脚本在此基础上演示。')
}

main()
    .then(() => redis.quit())
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
