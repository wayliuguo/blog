'use strict'

// 两种常用限流：INCR 固定窗口、ZSet 滑动窗口
require('dotenv').config()
const redis = require('./client')

const PREFIX = 'demo:limit:'
const TOTAL = 50
const LIMIT = 10
const WINDOW_MS = 1000

// 固定窗口：INCR + 首次 EXPIRE；简单，但窗口切换点可能有 2 倍突发
async function fixedWindow(key) {
    let passed = 0
    let rejected = 0
    for (let i = 0; i < TOTAL; i++) {
        const count = await redis.incr(key)
        if (count === 1) await redis.expire(key, WINDOW_MS / 1000)
        if (count <= LIMIT) passed++
        else rejected++
    }
    return { passed, rejected }
}

// 滑动窗口：ZSet 存每次请求的时间戳，先裁掉窗口外的，再看窗口内数量
async function slidingWindow(key) {
    let passed = 0
    let rejected = 0
    for (let i = 0; i < TOTAL; i++) {
        const t = Date.now()
        const member = t + '-' + i // 同一毫秒内也不互相覆盖
        await redis.zadd(key, t, member)
        await redis.zremrangebyscore(key, 0, t - WINDOW_MS)
        if ((await redis.zcard(key)) <= LIMIT) passed++
        else {
            await redis.zrem(key, member)
            rejected++
        }
    }
    return { passed, rejected }
}

async function main() {
    console.log('\n===== 固定窗口：INCR + 首次 EXPIRE（1s 内最多 ' + LIMIT + ' 次）=====')
    const fk = PREFIX + 'fixed'
    const f = await fixedWindow(fk)
    console.log(TOTAL, '次请求：通过', f.passed, '次，拒绝', f.rejected, '次')
    console.log('缺点：窗口切换瞬间（旧窗口末尾 + 新窗口开头）可能放行约 2 倍流量。')

    console.log('\n===== 滑动窗口：ZSet 时间戳（1s 内最多 ' + LIMIT + ' 次）=====')
    const sk = PREFIX + 'sliding'
    const s = await slidingWindow(sk)
    console.log(TOTAL, '次请求：通过', s.passed, '次，拒绝', s.rejected, '次')
    console.log('优点：按真实时间裁剪，平滑无临界突发；生产里还要给 key 设过期避免残留。')
}

main()
    .then(async () => {
        const keys = await redis.keys(PREFIX + '*')
        if (keys.length) await redis.del(keys)
        console.log('\n已清理限流 key。')
        await redis.quit()
    })
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
