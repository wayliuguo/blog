# Redis 基础

## 环境准备

```bash
docker run -d --name redis-demo -p 6379:6379 redis:alpine   # 或本地已有 Redis

cd node/Redis/code/Redis 基础
cp .env.example .env   # 按需改 REDIS_HOST / REDIS_PORT / REDIS_PASSWORD
npm install
npm run init           # 唯一造数入口：先清 demo:*，再写入固定数据
```

`npm run init` 可反复执行，跑完得到一套全局共用的演示数据（统一 `demo:` 前缀、TTL 3600 秒）：

| key | 类型 | 内容 | 用于 |
|:---|:---|:---|:---|
| `demo:product:1` | String(JSON) | `{id:1,name:'无线蓝牙耳机',price:199,stock:20}` | String、Cache Aside |
| `demo:product:2` / `demo:product:3` | String(JSON) | 机械键盘 / 4K 显示器 | 批量读取场景 |
| `demo:user:1001` | String(JSON) | `{id:1001,name:'张三',age:28,city:'深圳'}` | 缓存对象 |
| `demo:profile:1001` | Hash | `name` / `age` / `city` | Hash 字段级更新 |
| `demo:queue:tasks` | List | `[task-1, task-2, task-3]` | 队列 FIFO |
| `demo:tags:node` | Set | `redis` / `node` / `typescript` | 去重 |
| `demo:rank:scores` | ZSet | `playerA:90` / `playerC:85` / `playerB:70` | 排行榜 |
| `demo:view:product:1` | String(计数) | `0` | INCR 原子自增 |

摘自 `./code/Redis 基础/src/init.js`（运行：`npm run init`）

```javascript
    // ---------- 1. 清场：删掉所有 demo: 前缀的 key，保证每次 init 结果一致 ----------
    console.log('=== 1. 清场：删除 demo:* ===')
    const oldKeys = await redis.keys('demo:*')
    if (oldKeys.length) {
        await redis.del(oldKeys)
        console.log('  已删除', oldKeys.length, '个旧 key')
    } else {
        console.log('  没有旧 key，跳过')
    }
```

摘自 `./code/Redis 基础/src/init.js`（运行：`npm run init`）

```javascript
    for (const p of PRODUCTS) {
        const key = `demo:product:${p.id}`
        await redis.set(key, JSON.stringify(p), 'EX', TTL)
        console.log('  SET', key, JSON.stringify(p), 'EX', TTL)
    }
```

实测输出（节选）：

```text
=== 5. 抽查 ===
  demo:product:1 = {"id":1,"name":"无线蓝牙耳机","price":199,"stock":20}
  demo:product:1 TTL = 3600 秒
  demo:rank:scores Top3 = [ 'playerA', '90', 'playerC', '85', 'playerB', '70' ]
完成：所有演示 key 统一 demo: 前缀、TTL 3600 秒，各脚本在此基础上演示。
```

Redis 没有「建库 + 表结构 + 造数」这一步：**写入什么 key 就是造数**。这是它和 MySQL 最大的思维差异，也是为什么每个示例都自己写 key、自己设 TTL。

## Redis 是什么

Redis（Remote Dictionary Server）是基于内存的键值数据库，Node 服务里主要承担「挡在数据库前面的那一层」。

| 用 Redis 做 | 典型场景 | 为什么不用 MySQL 顶 |
|:---|:---|:---|
| 缓存 | 商品详情、用户资料、接口响应 | 磁盘查询毫秒级，内存查询微秒级 |
| 分布式 Session | 多台服务共享登录态 | 不受单机内存/进程限制 |
| 计数器 | 浏览量、点赞数、库存计数 | `INCR` 原子自增，不用先读再写 |
| 排行榜 | 积分榜、热度榜 | ZSet 天然按分数排序 |
| 互斥与限流 | 防重复提交、API 防刷 | `SET NX` 和 ZSet 窗口都很快 |

| 维度 | MySQL | Redis |
|:---|:---|:---|
| 存储 | 磁盘，容量大 | 内存，受内存限制 |
| 数据结构 | 表 + 行 | String / Hash / List / Set / ZSet |
| 数据关系 | 外键、JOIN | 无关系模型，业务自己组织 key |
| 定位 | 数据的最终落脚点 | 临时数据、加速层，可丢失重建 |

Redis 快的原因可以压缩成三点：数据在内存；命令由单线程串行执行（没有锁竞争）；网络层用 IO 多路复用处理大量连接。本篇不展开底层结构与运维部署。

## 五种数据结构

| 类型 | 一句话 | 后端常见用法 |
|:---|:---|:---|
| String | 最基础的键值，可存 JSON / 数字 | 缓存对象、计数器 |
| Hash | 字段-值表，可单独改一个字段 | 用户资料、商品属性 |
| List | 有序可重复，两端进出 | 队列、最新列表 |
| Set | 无序不重复 | 去重、标签、共同好友 |
| ZSet | 每个成员带 score，按 score 排序 | 排行榜、延时队列、滑动窗口限流 |

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== String：商品详情（整体读写的 JSON）=====
    console.log('\n===== String：商品详情 =====')
    const product = JSON.parse(await redis.get('demo:product:1'))
    console.log('GET demo:product:1 =', product)
    console.log('适用：整体读写、结构简单的数据（缓存对象、计数器）。')
```

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== String：计数器（INCR 原子自增）=====
    console.log('\n===== String：计数器 INCR =====')
    await redis.set(TMP + 'view', 0, 'EX', 60)
    const c1 = await redis.incr(TMP + 'view')
    const c2 = await redis.incrby(TMP + 'view', 5)
    console.log('INCR 后 =', c1, '，INCRBY 5 后 =', c2, '（原子自增，无需先读再写）')
```

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== Hash：用户资料（字段可单独更新）=====
    console.log('\n===== Hash：用户资料 =====')
    const profile = await redis.hgetall('demo:profile:1001')
    console.log('HGETALL demo:profile:1001 =', profile)
    console.log('适用：字段会被单独更新的对象，如 HSET 只改 city 不必整体覆盖。')
```

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== List：队列（LPUSH + RPOP = FIFO）=====
    console.log('\n===== List：队列 =====')
    const queue = await redis.lrange('demo:queue:tasks', 0, -1)
    console.log('LRANGE demo:queue:tasks =', queue)
    await redis.lpush(TMP + 'queue', 'task-1', 'task-2')
    console.log('LPUSH 后 RPOP =', await redis.rpop(TMP + 'queue'), '（队头先出）')
```

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== Set：标签去重 =====
    console.log('\n===== Set：去重 =====')
    const tags = await redis.smembers('demo:tags:node')
    console.log('SMEMBERS demo:tags:node =', tags, '，SCARD =', await redis.scard('demo:tags:node'))
    await redis.sadd(TMP + 'online', 'u1', 'u2', 'u1')
    console.log('重复 SADD 后仍只有', await redis.smembers(TMP + 'online'), '（自动去重）')
```

摘自 `./code/Redis 基础/src/01-data-types.js`（运行：`npm run types`）

```javascript
    // ===== ZSet：排行榜（按分数排序）=====
    console.log('\n===== ZSet：排行榜 =====')
    const top = await redis.zrevrange('demo:rank:scores', 0, 2, 'WITHSCORES')
    console.log('ZREVRANGE demo:rank:scores Top3 =', top)
    console.log('适用：排行榜、延时队列（score 存执行时间戳）。')
```

**String 还是 Hash？** 整体读写、结构简单的对象用 String + JSON；字段会被单独更新的对象用 Hash（`HSET` 改一个字段，不必把整个 JSON 读出来再写回去）。

## Key 与 TTL

命名约定：`业务:实体:标识`，如 `demo:product:1`、`demo:user:1001`。统一前缀让清理、排查和监控都有规律可循。

写入缓存时**必须带 TTL**；没有 TTL 的 key 只能等内存紧张时被淘汰，什么时候消失不可控。

摘自 `./code/Redis 基础/src/02-expire.js`（运行：`npm run expire`）

```javascript
    const k1 = PREFIX + 'a'
    await redis.set(k1, 'hello')
    await redis.expire(k1, 100)
    console.log('EXPIRE 100 后 TTL =', await redis.ttl(k1), '(秒)')

    await redis.persist(k1)
    console.log('PERSIST 后 TTL =', await redis.ttl(k1), '（-1 表示永不过期）')

    const k2 = PREFIX + 'b'
    await redis.set(k2, 'world', 'EX', 200)
    console.log('SET ... EX 200 后 TTL =', await redis.ttl(k2), '(秒)')
```

| TTL 返回值 | 含义 |
|:---|:---|
| `> 0` | 剩余秒数 |
| `-1` | 永不过期 |
| `-2` | key 不存在（已过期或被删除） |

`SET ... EX` 比 `SET` + `EXPIRE` 两步更好：一条命令原子完成，不会出现「写了值但没设上过期」的半成品。

摘自 `./code/Redis 基础/src/02-expire.js`（运行：`npm run expire`）

```javascript
    const lockKey = PREFIX + 'lock'
    const r1 = await redis.set(lockKey, 'token1', 'NX', 'EX', 30)
    const r2 = await redis.set(lockKey, 'token2', 'NX', 'EX', 30)
    console.log('第一次 SET NX EX =', r1, '（OK，抢占成功）')
    console.log('第二次 SET NX EX =', r2, '（null，key 已存在，抢占失败）')
```

到期清理由 Redis 自己做：访问时检查（惰性删除）+ 后台抽样检查（定期删除）。应用侧只负责写入时设 TTL、数据变更时删缓存。

## Cache Aside

最常用、也最容易落地的缓存模式：

| 路径 | 动作 | 为什么 |
|:---|:---|:---|
| 读 | 查缓存 → 未命中查库 → 回写缓存并设 TTL | 热点请求不再打到数据库 |
| 写 | 先写库 → 再删缓存 | 懒加载，下次读时自然回写新值；避免多次无效更新缓存 |

摘自 `./code/Redis 基础/src/03-cache.js`（运行：`npm run cache`）

```javascript
    async function getProduct(id) {
        const cacheKey = PREFIX + 'product:' + id
        const cached = await redis.get(cacheKey)
        if (cached) return { data: JSON.parse(cached), hit: true }
        const db = await slowQuery(id)
        if (db) await redis.set(cacheKey, JSON.stringify(db), 'EX', 60)
        return { data: db, hit: false }
    }
```

摘自 `./code/Redis 基础/src/03-cache.js`（运行：`npm run cache`）

```javascript
    await redis.del(PREFIX + 'product:1') // 真实项目里先 UPDATE MySQL，再 DEL 这个 key
    console.log('DEL demo:cache:product:1：缓存失效，下次读取会回源重建')
    const r3 = await getProduct(1)
    console.log('再次读取：', r3.hit ? 'hit' : 'miss（已回源重建）', r3.data)
```

实测输出（节选）：

```text
第一次：缓存 miss，查库回写，耗时 126 ms，数据 = { id: 1, name: '无线蓝牙耳机', price: 199, stock: 20 }
第二次：缓存 hit，耗时 2 ms，数据 = { id: 1, name: '无线蓝牙耳机', price: 199, stock: 20 }
结论：命中缓存后耗时降低约 63 倍

===== 写路径：先写库，再删缓存 =====
DEL demo:cache:product:1：缓存失效，下次读取会回源重建
再次读取： miss（已回源重建） { id: 1, name: '无线蓝牙耳机', price: 199, stock: 20 }
```

为什么写路径是「删缓存」而不是「更新缓存」：更新缓存本身是一次写操作，并发写可能造成旧值覆盖新值；删缓存是懒加载，下次读取时以数据库为准回写。代价是短暂不一致，对绝大多数业务可接受。

## 缓存三大问题

### 穿透

查询一个根本不存在的数据，缓存里没有，每次都打到数据库。最低成本的防护是**缓存空值并设短 TTL**；更彻底的做法是在入口用布隆过滤器挡掉非法 id（本篇不展开）。

摘自 `./code/Redis 基础/src/03-cache.js`（运行：`npm run cache`）

```javascript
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
```

注意存进去的是字符串 `'null'`（`JSON.stringify(null)`），所以下一次 `get` 拿到的是 `'null'` 而不是 `null`——`cachedMiss === null` 就区分了「没缓存」和「缓存了空值」。空值 TTL 要短，否则真数据出现后还要等它过期。

### 击穿

热点 key 过期的瞬间，大量请求同时回源。用 `SET NX` 互斥锁只放一个请求去重建缓存，其余请求等一会重试。

摘自 `./code/Redis 基础/src/03-cache.js`（运行：`npm run cache`）

```javascript
        const locked = await redis.set(lockKey, requester, 'NX', 'EX', 5)
        if (!locked) {
            console.log(' ', requester, '未抢到锁，等 50ms 重试')
            await new Promise(r => setTimeout(r, 50))
            return getHotWithLock(requester)
        }
        console.log(' ', requester, '抢到锁，查库重建缓存')
        await redis.set(hotKey, JSON.stringify(await slowQuery(1)), 'EX', 60)
        await redis.del(lockKey)
```

锁的 TTL 必须大于重建缓存的最大耗时，否则锁先过期、缓存又被并发重建。

### 雪崩

大量 key 在同一时刻集中过期，数据库压力骤增。最简单的解法是给 TTL 加随机抖动，把过期时刻打散。

摘自 `./code/Redis 基础/src/03-cache.js`（运行：`npm run cache`）

```javascript
    const baseTTL = 60
    const uniform = []
    const jittered = []
    for (let i = 0; i < 10; i++) {
        uniform.push(baseTTL)
        jittered.push(baseTTL + Math.floor(Math.random() * 60))
    }
    console.log('统一 TTL 分布跨度 =', Math.max(...uniform) - Math.min(...uniform), 's（同一时刻集体过期）')
    console.log('抖动 TTL 分布跨度 =', Math.max(...jittered) - Math.min(...jittered), 's（分散过期）')
```

实测：统一 TTL 跨度为 0 秒，抖动后跨度约 45 秒。缓存预热（大促前批量灌入热点 key）本质上就是「批量写 + TTL 抖动」。

## 分布式锁

业务里的「同一订单只能提交一次」「同一商品不能超卖」需要跨进程互斥。Redis 锁的三要素：

| 要素 | 命令 / 做法 | 解决什么 |
|:---|:---|:---|
| 原子加锁 | `SET key token NX PX 30000` | 不存在才写入 + 自带过期，避免死锁 |
| 唯一 token | 随机字符串 | 标明锁是谁持有的 |
| 安全释放 | Lua 比对 value 一致才 `DEL` | 防止误删别人的锁 |

摘自 `./code/Redis 基础/src/04-lock.js`（运行：`npm run lock`）

```javascript
const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`
```

摘自 `./code/Redis 基础/src/04-lock.js`（运行：`npm run lock`）

```javascript
    const gotA = await redis.set(lockKey, tokenA, 'NX', 'PX', 30000)
    const gotB = await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)
    console.log('客户端A 获取锁 =', gotA, '（OK，成功）')
    console.log('客户端B 获取锁 =', gotB, '（null，未抢到）')

    console.log('\n===== 释放：Lua 比对 token 再 DEL =====')
    const released = await redis.eval(releaseScript, 1, lockKey, tokenA)
    console.log('A 用正确 token 释放 =', released, '（1，删除成功）')
```

实测输出（节选）：

```text
客户端A 获取锁 = OK （OK，成功）
客户端B 获取锁 = null （null，未抢到）
A 用正确 token 释放 = 1 （1，删除成功）
A 用旧 token 释放 = 0 （0，未删除，保护了 B 的锁）
```

为什么释放必须走 Lua：`GET` 比对和 `DEL` 分开写是两步，中间可能锁过期并被别人重新抢到，此时再 `DEL` 就会删掉新持有者的锁。锁的过期时间必须大于业务最大执行时间。

## 限流

| 算法 | 做法 | 取舍 |
|:---|:---|:---|
| 固定窗口 | `INCR` 计数，第一次请求 `EXPIRE` | 最简单，但窗口切换点可能有约 2 倍突发 |
| 滑动窗口 | ZSet 存每次请求时间戳，裁掉窗口外记录后数窗口内数量 | 平滑无临界突发，API 防刷首选 |

摘自 `./code/Redis 基础/src/05-rate-limit.js`（运行：`npm run limit`）

```javascript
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
```

摘自 `./code/Redis 基础/src/05-rate-limit.js`（运行：`npm run limit`）

```javascript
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
```

实测：1 秒内最多 10 次，50 次请求下两种算法都是「通过 10 次，拒绝 40 次」。滑动窗口的 ZSet key 也要设过期，否则请求稀疏时这些 key 会一直留在 Redis 里。
