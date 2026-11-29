# Redis 操作篇

> 三段式的第三段：《Redis 基础》讲五种结构与概念，《Redis 进阶》讲缓存模式、锁、限流等机制原理，本篇讲**在 Node 里怎么用**。所有代码逐字来自配套工程 `node/Redis/code/redis-demo`（ioredis 全解，12 个脚本已全部实跑验证），环境准备见《Redis 进阶》篇首。

## 连接管理

所有脚本共用一个连接封装，连接参数走 `.env`：

> 摘自 `code/redis-demo/src/client.js`

```js
'use strict'

// 加载 .env 中的配置（若没有 .env 则用默认值）
require('dotenv').config()

const Redis = require('ioredis')

const options = {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT) || 6379,
    db: Number(process.env.REDIS_DB) || 0,
    // 连接断开时按指数退避重连，最多每 2 秒一次
    retryStrategy: times => Math.min(times * 200, 2000)
}

// 密码为空时不传 password，否则 ioredis 会向无密码的 Redis 发起 AUTH 而报错
if (process.env.REDIS_PASSWORD) {
    options.password = process.env.REDIS_PASSWORD
}

const redis = new Redis(options)

// 连接成功日志
redis.on('connect', () => {
    console.log('[client] 已连接到 Redis')
})

// 连接错误日志（例如 Redis 未启动、网络不通、密码错误）
redis.on('error', err => {
    console.error('[client] Redis 连接出错：', err.message)
})

module.exports = redis
```

三个要点：

1. **单例复用**：一个进程一个 Redis 实例（它内部自带连接复用），到处 `new Redis()` 会撑爆连接数
2. **retryStrategy**：断线后按 `times * 200ms` 指数退避重连，封顶 2 秒；返回 `null` 则放弃重连（演示脚本用，服务进程别这么配）
3. **必须监听 error**：不监听时连接错误会以未捕获异常形式抛出，直接打崩进程

## 五种数据结构的 Node 用法

> 摘自 `code/redis-demo/src/01-data-types.js`（运行：`npm run types`）

```js
await redis.set(userKey, JSON.stringify({ id: 1001, name: '张三', age: 28 }), 'EX', 60)
const user = await redis.get(userKey)

// ===== String：计数器（INCR）=====
await redis.set(counterKey, 0)
const c1 = await redis.incr(counterKey)
const c2 = await redis.incrby(counterKey, 5)

// ===== Hash：存对象 =====
await redis.hset(hashKey, 'name', '张三', 'age', '28', 'city', '北京')
const profile = await redis.hgetall(hashKey)
// Hash 可只更新单个字段（如 HSET age 29），而用 String 存 JSON 必须整体覆盖重写

// ===== List：LPUSH / RPOP 简易队列 =====
await redis.lpush(queueKey, 'task-3', 'task-2', 'task-1')
const pop1 = await redis.rpop(queueKey) // 队头取出（先进先出）

// ===== Set：去重（在线用户 / 标签）=====
await redis.sadd(onlineKey, 'u1', 'u2', 'u3', 'u1')
const size = await redis.scard(onlineKey) // 重复 SADD 不增加 → 3

// ===== ZSet：排行榜 + 延时队列 =====
await redis.zadd(scoresKey, 90, 'playerA', 85, 'playerC', 70, 'playerB')
const top3 = await redis.zrevrange(scoresKey, 0, 2, 'WITHSCORES')
// ZSet 也能当延时队列：score 存执行时间戳，轮询取 score <= now 的成员
```

实测输出（节选）：

```
INCR 后： 1  INCRBY 5 后： 6 （原子自增，无需先读再写）
HGETALL 结果： { name: '张三', age: '28', city: '北京' }
在线用户（自动去重）： [ 'u1', 'u2', 'u3' ]  数量 SCARD = 3
```

Node 侧的习惯：**对象存 String（JSON 序列化）还是 Hash？** 字段会被单独更新的对象用 Hash，整体读写、结构简单的用 String + JSON。

## 键过期与 TTL

> 摘自 `code/redis-demo/src/02-expire.js`（运行：`npm run expire`）

```js
// ---------- SET EX：设置值同时设过期（比 SET + EXPIRE 两步原子） ----------
await redis.set('demo:ttl:key', 'value', 'EX', 3);

// ---------- SET NX EX：不存在才设置（分布式锁的地基） ----------
console.log('第一次 SET NX EX:', await redis.set('demo:ttl:nx', 'v1', 'EX', 2, 'NX')); // 'OK'
console.log('第二次 SET NX EX:', await redis.set('demo:ttl:nx', 'v2', 'EX', 2, 'NX')); // null，键已存在

// ---------- 盯着 TTL 看它自然过期 ----------
for (let i = 0; i < 10; i++) {
  const ttl = await redis.ttl('demo:ttl:key');
  const exists = await redis.exists('demo:ttl:key');
  console.log(`t+${i * 0.3}s  TTL=${ttl}  EXISTS=${exists}`);
  if (!exists) break;
  await new Promise((r) => setTimeout(r, 300));
}
```

实测：`SET NX EX` 第二次返回 `null`；TTL 从 3 递减到 0 后 `EXISTS` 变 0。**Node 侧纪律：所有缓存类 key 写入时必须带 TTL**——忘了设 TTL 的 key 只能靠 maxmemory 淘汰兜底（策略见进阶篇）。

## Cache-Aside 服务层封装

把进阶篇的 Cache Aside 模式封装成业务侧可直接用的四个函数：

> 摘自 `code/redis-demo/src/09-cache-service.js`（运行：`npm run service`）

```js
// ===== 封装：业务侧只调这几个方法，不碰连接与序列化细节 =====
const cache = {
    // 读：自动反序列化，缓存里没有则返回 null
    async get(key) {
        const data = await redis.get(PREFIX + key)
        return data ? JSON.parse(data) : null
    },

    // 写：自动序列化；传了 ttl 用 SETEX，否则永久有效
    async set(key, value, ttl) {
        const data = JSON.stringify(value)
        if (ttl) {
            await redis.setex(PREFIX + key, ttl, data)
        } else {
            await redis.set(PREFIX + key, data)
        }
    },

    // 删：数据变更后让缓存失效，下次读取时再回源重建
    async del(key) {
        await redis.del(PREFIX + key)
    },

    // 加锁：SET key value NX EX 一条命令完成「不存在才写入 + 带过期时间」
    async lock(key, ttl = 10) {
        const result = await redis.set(PREFIX + 'lock:' + key, '1', 'NX', 'EX', ttl)
        return result === 'OK'
    },

    // 解锁：业务执行完就释放
    async unlock(key) {
        await redis.del(PREFIX + 'lock:' + key)
    }
}

// ===== Cache-Aside 读：查缓存 → 未命中查库并回写 =====
async function read(key, ttl) {
    const cached = await cache.get(key)
    if (cached) return cached
    const data = await dbQuery(key)
    if (data) await cache.set(key, data, ttl)
    return data
}

// ===== Cache-Aside 写：先写库，再删缓存（而不是更新缓存） =====
async function write(key, value) {
    await dbUpdate(key, value)
    await cache.del(key) // 删除缓存，而不是更新缓存：懒加载，下次读取时再回写
}
```

实测输出：

```
第一次读（缓存未命中，查库并回写）： { id: 1, name: '张三', age: 28 }
第二次读（直接命中缓存）： { id: 1, name: '张三', age: 28 }
先写库再删缓存，此时再读： { id: 1, name: '张三', age: 29 } （已回源到最新数据 age:29）
```

两个封装决策值得记住：**写路径删缓存而不是更新缓存**（懒加载，避免并发写导致缓存与库不一致）；**key 统一前缀**（`demo:service:`）让清理和排查有规律可循。

## 缓存三大问题的工程化

进阶篇讲了穿透/击穿/雪崩的原理，工程实现都在一个脚本里：

> 摘自 `code/redis-demo/src/03-cache.js`（运行：`npm run cache`）

```js
// ---------- 穿透：查不存在的数据，缓存空值挡住重复打库 ----------
const missingKey = 'demo:cache:product:9999';
let miss = await redis.get(missingKey);
if (!miss) {
  const db = null; // 查库也是空
  if (db === null) {
    await redis.set(missingKey, '', 'EX', 30); // 缓存空值（短 TTL）
  }
}

// ---------- 击穿：热点 key 过期瞬间，互斥锁让只有一个请求查库 ----------
const hotKey = 'demo:cache:hot';
async function getHot() {
  const hit = await redis.get(hotKey);
  if (hit) return JSON.parse(hit);
  // 互斥锁：只有抢到锁的请求去查库回填，其余请求短暂等待后重读
  const ok = await redis.set(hotKey + ':lock', '1', 'EX', 3, 'NX');
  if (ok) {
    const fresh = await queryDb(2);
    await redis.set(hotKey, JSON.stringify(fresh), 'EX', 60);
    await redis.del(hotKey + ':lock');
    return fresh;
  }
  await sleep(50);
  return JSON.parse(await redis.get(hotKey));
}

// ---------- 雪崩：大批 key 同时过期。给 TTL 加随机抖动 ----------
for (const id of [1, 2, 3]) {
  const jitter = Math.floor(Math.random() * 30); // 0~30s 随机抖动
  await redis.set(`demo:cache:batch:${id}`, `"商品${id}"`, 'EX', baseTtl + jitter);
}
```

实测输出（节选）：

```
第一次 miss: 101ms（查库）
第二次 hit: 1ms（缓存）
统一 TTL 分布跨度 = 0 s（同一时刻集体过期 => 雪崩）
抖动 TTL 分布跨度 = 43 s（过期时刻分散，避免集中失效）
```

## Pipeline：批量写入与缓存预热

逐条 `await set()` 是 100 次网络往返；Pipeline 攒一批命令一次发出：

> 摘自 `code/redis-demo/src/08-pipeline.js`（运行：`npm run pipeline`）

```js
// 缓存预热：用 Pipeline 把热点数据批量灌入 Redis
async function warmUpCache(products) {
    const pipeline = redis.pipeline() // 先攒在本地队列里，exec() 时才一次性发出
    for (const product of products) {
        const key = PREFIX + 'product:' + product.id
        const ttl = 3600 + Math.floor(Math.random() * 300) // 随机过期时间，避免大量 key 在同一刻集体失效
        pipeline.setex(key, ttl, JSON.stringify(product))
    }
    return pipeline.exec() // 返回 [[err, result], ...]，与命令顺序一一对应
}
```

实测：100 条批量写入 **5ms** 完成，TTL 抖动跨度 143s。预热（大促前把热点数据灌进缓存）就 = 查库 + Pipeline 批量写入 + TTL 抖动。

## 分布式锁

进阶篇原理的三要素落地：`SET key value NX PX` 加锁、Lua 比对 token 释放：

> 摘自 `code/redis-demo/src/04-lock.js`（运行：`npm run lock`）

```js
// 安全释放脚本：只有当前锁的 token 与传入一致才删除，防止误删别人的锁
const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`

async function main() {
    const lockKey = PREFIX + 'order:1001'

    // ===== 三要素：SET key value NX PX =====
    const tokenA = 'token-A-' + Math.random().toString(36).slice(2)
    const tokenB = 'token-B-' + Math.random().toString(36).slice(2)

    const gotA = await redis.set(lockKey, tokenA, 'NX', 'PX', 30000)
    const gotB = await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)  // null：A 已持有

    // ===== 安全释放：Lua 比对 token 再 DEL =====
    const released = await redis.eval(releaseScript, 1, lockKey, tokenA)   // 1：删除成功

    // ===== 反例：A 拿旧 token 释放，B 正持有锁 =====
    const gotB2 = await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)
    const wrongRelease = await redis.eval(releaseScript, 1, lockKey, tokenA) // 0：未删除，保护了 B 的锁
}
```

实测输出：

```
客户端A 获取锁： OK （返回 OK，成功）
客户端B 获取锁： null （返回 null，未获取到锁，稍后重试）
客户端A 用正确 token 释放，结果 = 1 （1 表示删除成功）
客户端A 用旧 token 释放：结果 = 0 （0 表示未删除，保护了 B 的锁）
```

两个必记细节：**value 用随机 token**（锁是"谁的"只有持有者知道）；**释放必须走 Lua**（GET 比对与 DEL 是两步，分开写就有竞态窗口）。业务可能超过锁 TTL 时要 watchdog 续期（脚本尾部 `pexpire` 演示了续期命令）。

## 限流

三种算法在同一脚本对照，限流阈值 50/秒、200 次请求：

> 摘自 `code/redis-demo/src/05-rate-limit.js`（运行：`npm run limit`）

```js
// 固定窗口：INCR + 首次 EXPIRE
async function fixedWindow(key, limit, total) {
    for (let i = 0; i < total; i++) {
        const count = await redis.incr(key)
        if (count === 1) await redis.expire(key, 1) // 首个请求开启 1s 窗口
        if (count <= limit) passed++
        else rejected++
    }
}

// 滑动窗口：用 ZSet 记录每次请求时间戳，裁剪 1s 外的记录后看数量
async function slidingWindow(key, limit, total) {
    for (let i = 0; i < total; i++) {
        const t = Date.now()
        await redis.zadd(key, t, t + '-' + i)
        await redis.zremrangebyscore(key, 0, t - 1000) // 删除 1s 前的记录
        const size = await redis.zcard(key)
        if (size <= limit) passed++
        else {
            await redis.zrem(key, t + '-' + i)
            rejected++
        }
    }
}
```

实测输出：

```
固定窗口：200 次请求通过 50 次，拒绝 150 次
滑动窗口：200 次请求通过 50 次，拒绝 150 次
令牌桶：200 次请求通过 56 次，拒绝 144 次
```

选型：固定窗口最简单（有临界突发问题）；滑动窗口最平滑（API 防刷首选，ZSet 方案）；令牌桶容忍短时突发（保护下游）。NestJS 里通常不手写——`@nestjs/throttler` 内置了类似机制（见项目实践）。

## 排行榜与全局 ID

ZSet 排行榜（加分冲榜 + 带日期自动过期的当日榜）：

> 摘自 `code/redis-demo/src/06-rank.js`（运行：`npm run rank`）

```js
await redis.zincrby(rankKey, 300, '辅助')                 // 加分冲榜
const rank = await redis.zrevrank(rankKey, '辅助')        // 当前排名（降序第几）
// 当日榜：key 带日期 + 24h 过期，第二天自然开新榜
const dailyKey = PREFIX + 'daily:' + new Date().toISOString().slice(0, 10)
await redis.expire(dailyKey, 86400)
```

实测输出：

```
Top 3（分数从高到低）：
  #1  刺客 - 2000 分
  #2  法师 - 1800 分
  #3  射手 - 1500 分
辅助 +300 后：当前分数 1200，排名第 4
当日榜 key = demo:rank:daily:2026-11-29 （已设 24h 过期）
```

全局 ID 生成器（`INCR` 原子自增，多实例不重号）：

> 摘自 `code/redis-demo/src/10-idgen.js`（运行：`npm run idgen`）

```js
// 生成 ID：前缀 + 日期 + 6 位自增序列，例如 ORDER20240101000001
async function nextId(bizType) {
    const today = new Date()
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '')
    const key = PREFIX + bizType + ':' + dateStr

    const seq = await redis.incr(key) // 每天从 1 开始自增
    if (seq === 1) {
        await redis.expire(key, 86400 * 2) // 首次自增时设 2 天过期，防止 key 无限堆积
    }

    return bizType + dateStr + String(seq).padStart(6, '0')
}
```

实测输出：

```
连续生成 3 个订单号： [ 'ORDER20261129000001', 'ORDER20261129000002', 'ORDER20261129000003' ]
计数器 key = demo:idgen:ORDER:20261129 ，TTL = 172800 s
```

## Lua 原子扣库存

「判断库存 + 扣减」两条命令之间可能被别的请求插队。Lua 脚本在 Redis 内原子执行，多实例并发也不超卖：

> 摘自 `code/redis-demo/src/12-lua-stock.js`（运行：`npm run lua-stock`）

```js
// 扣减库存并检查：库存不足返回 0，扣减成功返回 1
const stockScript = `
    local stock = redis.call('GET', KEYS[1])
    if not stock or tonumber(stock) <= 0 then
        return 0
    end
    redis.call('DECR', KEYS[1])
    return 1
`

async function main() {
    const stockKey = PREFIX + 'product:1001:stock'
    await redis.set(stockKey, 2)
    for (let i = 1; i <= 3; i++) {
        const result = await redis.eval(stockScript, 1, stockKey)
        console.log(`第 ${i} 次扣减：result = ${result}`, result === 1 ? '（扣减成功）' : '（库存不足，未扣减）')
    }
}
```

实测输出：

```
初始库存 = 2
第 1 次扣减：result = 1 （扣减成功）
第 2 次扣减：result = 1 （扣减成功）
第 3 次扣减：result = 0 （库存不足，未扣减）
剩余库存 = 0
```

纯 Redis 计数库存适合秒杀计数这类场景；涉及订单、账务的扣减还是落 MySQL + 行锁（见《MySQL 操作篇》事务与锁），Redis 只做前置挡量。

## 监控

> 摘自 `code/redis-demo/src/11-monitor.js`（运行：`npm run monitor`）

```js
// 把 INFO 返回的多行文本按字段名解析成结构化数据
function parseInfo(info) {
    const lines = info.split('\n')
    return {
        connectedClients: parseInt(lines.find(l => l.startsWith('connected_clients:'))?.split(':')[1] || '0'),
        usedMemory: parseInt(lines.find(l => l.startsWith('used_memory:'))?.split(':')[1] || '0'),
        evictedKeys: parseInt(lines.find(l => l.startsWith('evicted_keys:'))?.split(':')[1] || '0')
    }
}

// 三类告警阈值
const THRESHOLD = {
    connectedClients: 1000, // 连接数超过 1000 条告警
    usedMemory: 1024 * 1024 * 1024, // 内存超过 1GB 告警
    evictedKeys: 0 // 一旦出现淘汰就告警
}
```

实测输出：

```
connected_clients = 1
used_memory       = 2362536 bytes
evicted_keys      = 0
```

`evicted_keys > 0` 是最值得盯的信号——它意味着 Redis 已经开始淘汰数据，缓存命中率和数据正确性都可能受影响。

## 配套代码

本篇的可运行示例在仓库 `node/Redis/code/redis-demo`（环境准备见《Redis 进阶》篇首）。

| 文件 | 运行命令 | 对应小节 |
| --- | --- | --- |
| `src/client.js` | （被全部脚本共用） | 连接管理 |
| `src/01-data-types.js` | `npm run types` | 五种数据结构的 Node 用法 |
| `src/02-expire.js` | `npm run expire` | 键过期与 TTL |
| `src/03-cache.js` | `npm run cache` | 缓存三大问题的工程化 |
| `src/04-lock.js` | `npm run lock` | 分布式锁 |
| `src/05-rate-limit.js` | `npm run limit` | 限流 |
| `src/06-rank.js` | `npm run rank` | 排行榜 |
| `src/07-pubsub.js` | `npm run pubsub` | 发布订阅 |
| `src/08-pipeline.js` | `npm run pipeline` | Pipeline |
| `src/09-cache-service.js` | `npm run service` | Cache-Aside 服务层封装 |
| `src/10-idgen.js` | `npm run idgen` | 全局 ID |
| `src/11-monitor.js` | `npm run monitor` | 监控 |
| `src/12-lua-stock.js` | `npm run lua-stock` | Lua 原子扣库存 |

运行方式见 `redis-demo/README.md`。NestJS 里的集成（Module 封装、缓存失效、限流 Guard）见「NestJS 入门 / 数据库与缓存集成」与「项目实践」。

---
