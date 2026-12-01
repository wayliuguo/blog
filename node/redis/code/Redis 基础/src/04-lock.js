'use strict'

// 分布式锁：SET NX PX 加锁 + Lua 比对 token 释放（防止误删别人的锁）
require('dotenv').config()
const redis = require('./client')

const PREFIX = 'demo:lock:'

// 安全释放：GET 比对一致才 DEL，两步合并在 Redis 内原子执行
const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`

async function main() {
    const lockKey = PREFIX + 'order:1001'
    const tokenA = 'token-A-' + Math.random().toString(36).slice(2)
    const tokenB = 'token-B-' + Math.random().toString(36).slice(2)

    console.log('\n===== 加锁：SET key token NX PX 30000 =====')
    const gotA = await redis.set(lockKey, tokenA, 'NX', 'PX', 30000)
    const gotB = await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)
    console.log('客户端A 获取锁 =', gotA, '（OK，成功）')
    console.log('客户端B 获取锁 =', gotB, '（null，未抢到）')

    console.log('\n===== 释放：Lua 比对 token 再 DEL =====')
    const released = await redis.eval(releaseScript, 1, lockKey, tokenA)
    console.log('A 用正确 token 释放 =', released, '（1，删除成功）')

    console.log('\n===== 反例：旧 token 不能删别人的锁 =====')
    await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)
    const wrongRelease = await redis.eval(releaseScript, 1, lockKey, tokenA)
    console.log('A 用旧 token 释放 =', wrongRelease, '（0，未删除，保护了 B 的锁）')

    console.log('\n结论：锁 value 用随机 token；释放必须走 Lua，不能先 GET 再 DEL 两步分开写。')
}

main()
    .then(async () => {
        const keys = await redis.keys(PREFIX + '*')
        if (keys.length) await redis.del(keys)
        await redis.quit()
    })
    .catch(async e => {
        console.error('执行出错：', e)
        await redis.quit()
        process.exit(1)
    })
