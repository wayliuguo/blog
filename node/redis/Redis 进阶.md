# Redis 进阶

## 环境准备：演示 Redis 与演示 key

> 全篇示例共用一个本地 Redis（演示 key 统一用 `demo:` 前缀，脚本结束自动清理）。可运行脚本在仓库 `node/Redis/code/redis-demo`，Node 侧连接封装在 `src/client.js`（连接参数走 `.env`）。

```bash
# 方式一：Docker 启动一个演示 Redis
docker run -d --name redis-demo -p 6379:6379 redis:7-alpine

# 方式二：本地已有 Redis 直接用（密码按需在 .env 里配 REDIS_PASSWORD）

cd node/Redis/code/redis-demo
cp .env.example .env   # 按需改 REDIS_HOST / REDIS_PORT / REDIS_PASSWORD
npm install
```

后面每节不再重复交代环境，直接在跑好的脚本上看输出。Redis 没有建库造数这一步——**每个场景自己写演示 key 就是造数**，这也是它和 MySQL 的一个思维差异。

## Cache Aside：缓存读写的标准姿势

本篇大量示例取自配套脚本 `redis-demo`，采用 CommonJS 写法（`require(...)`）。

热点数据就是「查缓存 → 未命中查库 → 回写并设短 TTL」这套读写。配套脚本 `03-cache.js` 用一个约 100ms 的 `slowQuery` 模拟数据库，把命中前后的耗时都打了出来：

> 摘自 `./code/redis-demo/src/03-cache.js`（运行：`npm run cache`）

```javascript
    async function getProduct(id) {
        const cacheKey = PREFIX + 'product:' + id
        const cached = await redis.get(cacheKey)
        if (cached) return { data: JSON.parse(cached), hit: true }
        const db = await slowQuery(id)
        if (db) await redis.set(cacheKey, JSON.stringify(db), 'EX', 60) // 回写并设 TTL
        return { data: db, hit: false }
    }
```

热点列表这类数据给 5 分钟这种短 TTL（脚本里是 60 秒）即可，避免脏数据长期留在缓存里。

（本篇 12 个配套脚本已在本机 Redis 实跑验证，输出即文中所引。）

读写两条路径合起来就是 **Cache Aside 模式**。配套脚本 `09-cache-service.js` 把它写成了两个函数：

> 摘自 `./code/redis-demo/src/09-cache-service.js`（运行：`npm run service`）

```javascript
// ===== Cache-Aside 读：查缓存 → 未命中查库并回写 =====
async function read(key, ttl) {
    const cached = await cache.get(key)
    if (cached) return cached
    const data = await dbQuery(key)
    if (data) await cache.set(key, data, ttl)
    return data
}
// …
// ===== Cache-Aside 写：先写库，再删缓存（而不是更新缓存） =====
async function write(key, value) {
    await dbUpdate(key, value)
    await cache.del(key) // 删除缓存，而不是更新缓存：懒加载，下次读取时再回写
}
```

**为什么是删缓存而不是更新缓存？** 更新缓存是写操作，可能被多次无效更新浪费资源。删除缓存是懒加载，等下次读取时再回写。

| 策略 | 说明 | 优点 | 缺点 |
|------|------|------|------|
| Cache Aside | 读缓存，没有则查 DB 并回写；写 DB 后删缓存 | 简单，最常用 | 有短暂不一致 |
| Read/Write Through | 缓存层代理 DB 读写 | 一致性较好 | 实现复杂 |
| Write Behind | 异步批量写入 DB | 性能好 | 可能丢数据 |

## 缓存三大问题：穿透、击穿、雪崩

### 缓存穿透

**问题**：查询一个不存在的数据，缓存没有，每次都穿透到数据库。

配套脚本 `03-cache.js` 里的做法是**缓存空值**：

> 摘自 `./code/redis-demo/src/03-cache.js`（运行：`npm run cache`）

```javascript
    const missKey = PREFIX + 'product:999'
    const cachedMiss = await redis.get(missKey)
    if (cachedMiss === null) {
        const db = await slowQuery(999) // 数据库也查不到
        if (db === null) {
            // 缓存空值（短 TTL），让后续相同请求直接命中空值，不再打到数据库
            await redis.set(missKey, JSON.stringify(null), 'EX', 60)
            console.log('查不存在的 id，回源为空，缓存空值 60s')
            console.log('补充：更彻底的方案是在入口用布隆过滤器拦截非法 id，永远不查库。')
        }
    } else {
        console.log('命中缓存空值，直接返回，不再访问数据库')
    }
```

注意存进去的是字符串 `'null'`（`JSON.stringify(null)`），所以下一次 `get` 拿到的是 `'null'` 而不是 `null`——`cachedMiss === null` 就自然区分了「没缓存」和「缓存了空值」。空值 TTL 要短（这里 60 秒），否则真数据出现后还要等它过期。

另一种更彻底的方案是**布隆过滤器**：在入口先判断 key 是否可能存在，不可能的 id 直接挡掉，永远不查库（可用 Redisson 的 `RBloomFilter` 或自定义实现）。

### 缓存击穿

**问题**：缓存过期瞬间，大量请求同时访问同一个热点 key，直接打到数据库。

解决方案是**互斥锁**：用 `SET NX EX` 只放一个请求去查库重建缓存，其余请求等待后重试。配套脚本 `03-cache.js` 把「抢到锁」和「没抢到锁」两条路径都跑了一遍：

> 摘自 `./code/redis-demo/src/03-cache.js`（运行：`npm run cache`）

```javascript
    async function getHotWithLock(requester) {
        const cached = await redis.get(hotKey)
        if (cached) {
            console.log(`  [${requester}] 命中缓存，直接返回`)
            return
        }
        // 抢锁：只有一个请求能拿到锁去查库重建
        const locked = await redis.set(lockKey, requester, 'NX', 'EX', 5)
        if (!locked) {
            console.log(`  [${requester}] 未获取到锁，稍后重试`)
            await new Promise(r => setTimeout(r, 50))
            return getHotWithLock(requester)
        }
        console.log(`  [${requester}] 抢到锁，开始重建缓存`)
        const db = await slowQuery(1)
        await redis.set(hotKey, JSON.stringify(db), 'EX', 60)
        await redis.del(lockKey)
    }
```

脚本把请求方标识写进锁的 value（方便排查「锁在谁手上」），TTL 取 5 秒；没抢到锁的请求等 50ms 再重试。值得注意的是：**锁的 TTL 必须大于重建缓存的最大耗时**，否则锁先过期、缓存又被并发重建。

### 缓存雪崩

**问题**：大量缓存同时过期，导致数据库压力暴增。

最直接的解法是给 TTL 加随机值。配套脚本 `03-cache.js` 用 10 个 key 对比了「统一 TTL」和「抖动 TTL」的过期时刻分布：

> 摘自 `./code/redis-demo/src/03-cache.js`（运行：`npm run cache`）

```javascript
    const baseTTL = 60
    const uniform = []
    const jittered = []
    for (let i = 0; i < 10; i++) {
        uniform.push(baseTTL) // 统一 TTL
        jittered.push(baseTTL + Math.floor(Math.random() * 60)) // 加 0~60s 抖动
    }
    const uSpread = Math.max(...uniform) - Math.min(...uniform)
    const jSpread = Math.max(...jittered) - Math.min(...jittered)
    console.log('统一 TTL 分布跨度 =', uSpread, 's（同一时刻集体过期 => 雪崩）')
    console.log('抖动 TTL 分布跨度 =', jSpread, 's（过期时刻分散，避免集中失效）')
    console.log('结论：给 TTL 加随机抖动，可把过期冲击打散到不同时间点。')
```

除了加随机值，还有三种常见解法：

- **缓存预热**：系统上线前提前把热点数据加载进缓存（见后面「生产场景：缓存预热」）。
- **多级缓存**：本地缓存（如 `node-cache`）+ Redis 两级，本地先挡住一部分请求。
- **限流降级**：缓存大面积失效时，对打到数据库的请求限流。

## 生产场景：缓存预热

系统上线前或大促前，提前将热点数据加载到缓存，避免请求直接打到数据库。配套脚本 `08-pipeline.js` 用一个 `fakeHotProducts(100)` 顶替数据库查询，剩下的就是 Pipeline 批量写入：

> 摘自 `./code/redis-demo/src/08-pipeline.js`（运行：`npm run pipeline`）

```javascript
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
// …
    const products = fakeHotProducts(100)
    const t0 = Date.now()
    const warm = await warmUpCache(products)
    console.log(`预热完成：写入 ${warm.length} 条，耗时 ${Date.now() - t0}ms`)
    console.log('对比：逐条 await setex 要 100 次网络往返，Pipeline 只需 1 次。')
```

落到大促场景上，节奏是这样定的：

- **预热时间**：大促前 30 分钟跑一次；
- **预热频率**：每 5 分钟刷新一次热门数据；
- **定时任务**：用 cron 表达式调度上面这个脚本。

## 生产场景：全局 ID 生成器

用 Redis `INCR` 生成全局唯一 ID，适用场景是订单号、流水号、分布式 ID。配套脚本 `10-idgen.js` 把它做成一个函数：

> 摘自 `./code/redis-demo/src/10-idgen.js`（运行：`npm run idgen`）

```javascript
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
// …
    const ids = []
    for (let i = 0; i < 3; i++) {
        ids.push(await nextId('ORDER'))
    }
    console.log('连续生成 3 个订单号：', ids)
```

key 里带日期，所以每天自然从 1 开始；只有 `seq === 1` 那一次才设过期（2 天），既避免每次都 `EXPIRE`，又防止 key 无限堆积。生成出来的形态就是 `ORDER` + `20240101` + `000001`。

## 分布式锁：SET NX 加锁、Lua 比对释放

加锁用 `SET key value NX EX ttl`（脚本里用 `PX` 毫秒粒度，语义相同），解锁**必须用 Lua 比对 value 再删**，否则会误删别人的锁。配套脚本 `04-lock.js` 把加锁、正常释放、以及「拿旧 token 释放」的反例都跑了一遍：

> 摘自 `./code/redis-demo/src/04-lock.js`（运行：`npm run lock`）

```javascript
// 安全释放脚本：只有当前锁的 token 与传入一致才删除，防止误删别人的锁
const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`
// …
    const lockKey = PREFIX + 'order:1001'
// …
    const gotA = await redis.set(lockKey, tokenA, 'NX', 'PX', 30000)
    console.log('客户端A 获取锁：', gotA, '（返回 OK，成功）')
    const gotB = await redis.set(lockKey, tokenB, 'NX', 'PX', 30000)
    console.log('客户端B 获取锁：', gotB, '（返回 null，未获取到锁，稍后重试）')
// …
    const released = await redis.eval(releaseScript, 1, lockKey, tokenA)
    console.log('客户端A 用正确 token 释放，结果 =', released, '（1 表示删除成功）')
// …
    const wrongRelease = await redis.eval(releaseScript, 1, lockKey, tokenA)
    console.log('客户端A 用旧 token 释放：结果 =', wrongRelease, '（0 表示未删除，保护了 B 的锁）')
```

锁的 value 应该是一条唯一标识（脚本用的是 `token-A-` + 随机串），而不是固定的 `'1'`——否则没法判断「这把锁是不是我加的」。加锁成功返回 `'OK'`，key 已存在时返回 `null`。

多节点场景用 **Redlock 算法**（Redis 官方推荐）：需要至少 3 个独立 Redis 节点，客户端依次向所有节点申请锁，**半数以上节点成功且总耗时 < TTL，才算获取成功**。它是一套跨节点的加锁流程，没有单个脚本能独立跑起来。

## 限流：滑动窗口

用 ZSet 记录每次请求的时间戳，先把窗口外的记录裁掉，再看窗口内的数量是否超限。配套脚本 `05-rate-limit.js` 在 1 秒内模拟 200 次请求、阈值 50：

> 摘自 `./code/redis-demo/src/05-rate-limit.js`（运行：`npm run limit`）

```javascript
// 滑动窗口：用 ZSet 记录每次请求时间戳，裁剪 1s 外的记录后看数量
async function slidingWindow(key, limit, total) {
    let passed = 0
    let rejected = 0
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
    return { passed, rejected }
}
```

成员用一个「时间戳 + 序号」的唯一串（`t + '-' + i`），所以同一毫秒内的多次请求也不会互相覆盖。生产里还应该给限流 key 设过期（`expire(key, 窗口秒数)`），否则这些 key 会一直留在 Redis 里。

## 过期与内存淘汰：应用侧设 TTL，Redis 侧管回收

过期有两个来源：定时过期（写入时或事后设 TTL）与惰性/定期删除都由 Redis 负责，**数据变更时删缓存则是应用层的责任**。配套脚本 `02-expire.js` 把 `EXPIRE` / `TTL` / `PERSIST` / `SET ... EX` 的返回值都打了出来：

> 摘自 `./code/redis-demo/src/02-expire.js`（运行：`npm run expire`）

```javascript
    const k1 = PREFIX + 'a'
    await redis.set(k1, 'hello')
    await redis.expire(k1, 100) // 设置 100 秒过期
    console.log('EXPIRE 100 后 TTL =', await redis.ttl(k1), '(秒)')
// …
    await redis.persist(k1) // 取消过期
    console.log('PERSIST 后 TTL =', await redis.ttl(k1), '（-1 表示永不过期）')
// …
    const k2 = PREFIX + 'b'
    await redis.set(k2, 'world', 'EX', 200) // 写入时直接带过期
    console.log('SET ... EX 200 后 TTL =', await redis.ttl(k2), '(秒)')
```

Redis 侧用**惰性删除 + 定期删除**两种策略回收过期 key：

- **惰性删除**：访问一个 key 时检查是否过期，过期则删除并返回 nil
- **定期删除**：每隔 100ms 随机抽取一批设置了过期时间的 key 检查（`redis.conf` 里 `hz 10` 控制频率）

内存不足时，淘汰策略决定谁被牺牲：

| 策略 | 说明 | 适用场景 |
|------|------|---------|
| `noeviction` | 不淘汰，写操作返回错误（默认） | 严格数据不丢失 |
| `allkeys-lru` | 淘汰最近最少使用的 key | 缓存场景（最常用） |
| `allkeys-lfu` | 淘汰最不经常使用的 key | 缓存场景 |
| `volatile-lru` | 淘汰设置了过期时间中最近最少使用的 key | 有混合数据 |
| `volatile-lfu` | 淘汰设置了过期时间中最不经常使用的 key | 有混合数据 |
| `volatile-ttl` | 淘汰即将过期的 key | 有混合数据 |
| `allkeys-random` | 随机淘汰 | 不常用 |
| `volatile-random` | 在设置了过期时间的 key 中随机淘汰 | 不常用 |

```bash
# 配置（redis.conf）
maxmemory 1gb           # 最大内存限制
maxmemory-policy allkeys-lru  # 淘汰策略
```

## 高可用：主从复制、哨兵与 Cluster

### 主从复制

主节点（Master）负责写操作，从节点（Slave）负责读操作，实现读写分离。

```bash
# 从节点配置（redis.conf）
replicaof 127.0.0.1 6379  # 设置主节点地址
```

复制流程：从节点发送 `SYNC` → 主节点执行 `BGSAVE` 生成 RDB 快照 → RDB 发给从节点加载 → 后续写命令持续同步。

主从复制的作用：**读写分离**分担读压力、**数据备份**、以及作为**高可用基础**（主节点故障时从节点可升级）。

### 哨兵模式（Sentinel）

哨兵是一个分布式系统，用于监控 Redis 主从集群，自动故障转移。

```bash
# sentinel.conf
sentinel monitor mymaster 127.0.0.1 6379 2  # 2 表示至少 2 个哨兵同意才判定主节点下线
sentinel down-after-milliseconds mymaster 5000
sentinel failover-timeout mymaster 60000
```

哨兵的三件事：**监控**（周期性检查主从节点）、**自动故障转移**（主节点故障时选举新主）、**通知**（告知客户端新主地址）。

故障转移流程：主观下线 → 多个哨兵协商确认客观下线 → 从从节点中选举新主 → 从节点指向新主 → 通知客户端。

### Redis Cluster 集群

Redis Cluster 是 Redis 官方提供的分布式解决方案，自动分片，支持水平扩展。

```bash
# 创建集群
redis-cli --cluster create \
    127.0.0.1:6379 127.0.0.1:6380 \
    127.0.0.1:6381 127.0.0.1:6382 \
    127.0.0.1:6383 127.0.0.1:6384 \
    --cluster-replicas 1
```

数据分为 16384 个哈希槽（`HASH_SLOT = CRC16(key) % 16384`），每个节点负责一部分槽位。

### 与哨兵模式对比

| 特性 | 哨兵模式 | Cluster 集群 |
|------|---------|-------------|
| 数据分片 | 不支持 | 支持（16384 个槽位） |
| 扩展性 | 垂直扩展 | 水平扩展 |
| 读写分离 | 支持 | 支持 |
| 自动故障转移 | 支持 | 支持 |
| 适用场景 | 数据量小、高可用 | 数据量大、需要水平扩展 |

## 高级数据类型：Bitmap、HyperLogLog、GEO、Stream

### Bitmap（位图）

```bash
# 日活用户统计
SETBIT user:2024-01-01 100 1  # 用户 ID 100 在 2024-01-01 访问
SETBIT user:2024-01-01 101 1
BITCOUNT user:2024-01-01      # 统计当天访问用户数
```

### HyperLogLog（基数统计）

```bash
# UV 统计，占用 12KB 内存，误差约 0.81%
PFADD uv:2024-01-01 user1 user2 user3
PFCOUNT uv:2024-01-01          # 统计独立用户数
PFMERGE uv:2024-01 uv:2024-01-01 uv:2024-01-02  # 合并
```

### GEO（地理位置）

```bash
# 存储地理位置
GEOADD locations 116.397128 39.916527 "天安门"
GEOADD locations 121.473701 31.230416 "上海东方明珠"
GEODIST locations "天安门" "上海东方明珠" km  # 计算距离
GEORADIUS locations 116.397128 39.916527 100 km  # 半径 100km 内的位置
```

### Stream（消息队列）

Redis 5.0+ 提供，支持消息持久化、消费组、ACK 机制。

```bash
# 生产者
XADD mystream * name "张三" age 25

# 消费者
XREAD COUNT 10 BLOCK 5000 STREAMS mystream 0

# 消费组
XGROUP CREATE mystream mygroup $
XREADGROUP GROUP mygroup consumer1 COUNT 1 BLOCK 5000 STREAMS mystream >
```

## 持久化机制：RDB、AOF 与混合持久化

Redis 是内存数据库，但支持将数据持久化到磁盘，防止数据丢失。

### RDB（快照）

将内存中的数据定期保存到磁盘的二进制快照文件（dump.rdb）。

```bash
# 配置示例（redis.conf）
save 900 1       # 900 秒内至少有 1 个 key 被修改，触发快照
save 300 10      # 300 秒内至少有 10 个 key 被修改，触发快照
save 60 10000    # 60 秒内至少有 10000 个 key 被修改，触发快照

# 手动触发
BGSAVE           # 后台异步保存
SAVE             # 前台同步保存（阻塞）
```

**RDB 优点**：文件紧凑，适合备份和灾难恢复；恢复速度快
**RDB 缺点**：可能丢失最后一次快照之后的数据；数据量大时 fork 子进程可能耗时

### AOF（Append Only File）

将每个写操作以日志形式追加到文件中。

```bash
# 配置示例（redis.conf）
appendonly yes
appendfsync always     # 每次写操作都同步（最安全，最慢）
appendfsync everysec   # 每秒同步一次（默认，推荐）
appendfsync no         # 由操作系统决定何时同步（最快，最不安全）
```

**AOF 优点**：数据安全性高（最多丢失 1 秒数据）；可读性好
**AOF 缺点**：文件体积比 RDB 大；恢复速度比 RDB 慢

### AOF 重写

AOF 文件会不断增长，Redis 支持自动重写 AOF 文件，去除冗余命令。

```bash
# 配置示例（redis.conf）
auto-aof-rewrite-percentage 100   # 文件增长比例达到 100% 时触发重写
auto-aof-rewrite-min-size 64mb    # 文件至少达到 64MB 才触发重写

# 手动触发
BGREWRITEAOF
```

### 混合持久化（Redis 4.0+）

```bash
# 配置示例（redis.conf）
aof-use-rdb-preamble yes
```

RDB 快照作为 AOF 文件的前缀，结合 RDB 的快速恢复和 AOF 的高数据安全性。

| 持久化方式 | 数据安全性 | 恢复速度 | 文件大小 |
|-----------|-----------|---------|---------|
| RDB | 低（可能丢数据） | 快 | 小 |
| AOF | 高（最多丢 1s） | 慢 | 大 |
| 混合 | 高 | 快 | 中等 |

## Big Key 与 Hot Key

### Big Key 问题

Big Key 是指某个 key 存储了大量数据，导致操作耗时。

```
Big Key 的判定标准：
  String 类型：> 10KB
  Hash/List/Set/ZSet 类型：> 5000 个元素

Big Key 的危害：
  1. 操作耗时：读取、删除 Big Key 会阻塞 Redis
  2. 内存不均：集群模式下数据倾斜
  3. 网络开销：传输大数据包占用带宽

Big Key 的排查：
  redis-cli --bigkeys  # 扫描大 key（生产环境谨慎使用，有性能影响）
```

**Big Key 解决方案**：

```bash
# 1. 拆分大 Hash
# 原：HMSET user:10000 name "张三" orders:100 order:200 ... (含 10000 条订单)
# 改为：拆分为多个 Hash
HMSET user:10000:basic name "张三" age 25
HMSET user:10000:orders:202401 order:100 order:200
HMSET user:10000:orders:202402 order:300

# 2. 使用压缩
# 对大 JSON 字符串用 ZSTD 或 Snappy 压缩后再存储

# 3. 限流删除（避免阻塞）
# 删除大 List 时，用 LTRIM 分批删除
LTRIM biglist 0 999999  # 保留前 100 万条，删除后面的
# 或者用 UNLINK（异步删除，非阻塞）
UNLINK biglist  # 4.0+ 异步删除，不阻塞主线程
```

### Hot Key 问题

Hot Key 是指某个 key 被大量请求同时访问，导致某个 Redis 节点负载过高。

```
Hot Key 的判定标准：
  单个 key 的 QPS 超过 1万+
  某个节点的 CPU 比其他节点高很多

Hot Key 的解决方案：
  1. 本地缓存：在应用层缓存热点 key，减少 Redis 访问
  2. 读写分离：将读请求分散到从节点
  3. 数据分片：将 hot key 的副本分散到多个分片
  4. 限流：对热点 key 的访问进行限流保护
```

## 监控与诊断：慢查询、关键指标与多线程 IO

### 慢查询与延迟诊断

```bash
# 慢查询日志
# 配置（redis.conf）
slowlog-log-slower-than 10000    # 记录超过 10ms 的命令
slowlog-max-len 128              # 最多保留 128 条

# 查看慢查询
SLOWLOG GET 10                   # 查看最近 10 条慢查询
SLOWLOG LEN                      # 查看慢查询数量
SLOWLOG RESET                    # 清空慢查询日志

# 慢查询结果示例
# 1) 1) (integer) 1              ← 唯一 ID
#    2) (integer) 1735689600     ← 时间戳
#    3) (integer) 15000          ← 执行耗时（微秒）= 15ms
#    4) 1) "KEYS"                ← 命令
#       2) "user:*"              ← 参数（KEYS 导致慢查询）
#    5) "127.0.0.1:6379"         ← 客户端地址
```

### 关键监控指标

```bash
# 关键监控指标
# 1. 连接数
INFO clients
# connected_clients: 50          ← 当前连接数
# blocked_clients: 0             ← 阻塞的客户端（B* 命令导致）

# 2. 内存
INFO memory
# used_memory: 1.5G
# mem_fragmentation_ratio: 1.3   ← 碎片率

# 3. 命中率
INFO stats
# keyspace_hits: 1000000          ← 缓存命中次数
# keyspace_misses: 10000          ← 缓存未命中次数
# 命中率 = hits / (hits + misses) = 99%

# 4. 命令统计
INFO commandstats
# cmdstat_get:calls=500000,usec=3000000,usec_per_call=6.00
# cmdstat_set:calls=200000,usec=1000000,usec_per_call=5.00

# 5. 复制延迟
# 从节点执行
INFO replication
# master_last_io_seconds_ago: 0  ← 距上次同步秒数，> 30 表示延迟严重
```

内存告警阈值参考：内存使用超过 80% maxmemory → 告警；碎片率超过 1.5 → 告警；淘汰 key 数量（`evicted_keys`）持续增加 → 告警。

### Redis 6.0+ 多线程 IO

Redis 6.0 引入了多线程 IO，但仍然是单线程处理命令执行。

```bash
# 配置（redis.conf）
io-threads 4          # IO 线程数（建议不超过 CPU 核心数）
io-threads-do-reads yes  # 读请求也使用多线程

# 注意：多线程只用于 IO 读写，命令执行仍然是单线程
# 适合场景：网络 IO 密集型，如大量并发连接
# 通常单线程已经足够，大部分场景不需要开启
```

## Redis 事务：MULTI/EXEC 与 WATCH 乐观锁

Redis 事务提供了一种将多个命令打包执行的机制，但不支持回滚。

```bash
MULTI              # 开启事务
SET key1 "value1"  # 命令入队
SET key2 "value2"
EXEC               # 执行事务
# 或
DISCARD            # 取消事务
```

### WATCH 乐观锁

```bash
WATCH key          # 监视 key，如果 key 被修改，事务取消
MULTI
SET key "value"
EXEC
```

**注意**：Redis 事务不保证原子性——语法错误时全部不执行，运行时错误只影响错误命令。

## 在 Node 里怎么用（速览）

本篇的分布式锁、限流、Cache Aside 都已经是 Node 侧代码（ioredis 写法），日常开发记三条：

1. **连接**：`ioredis` 客户端 + key 前缀约定（见《Redis 基础》），连接串进环境变量
2. **场景**：缓存（Cache Aside）、分布式锁（SET NX + Lua）、限流（ZSet）三板斧覆盖 80% 需求
3. **系统化用法**：连接管理、Pipeline、各数据结构的封装、缓存服务层设计见《Redis 操作篇》

## 配套代码

本篇的可运行示例在仓库 `node/Redis/code/redis-demo`。

| 文件 | 对应小节 | 演示什么 |
| --- | --- | --- |
| `03-cache.js` | Cache Aside / 缓存三大问题 | 穿透 / 击穿 / 雪崩三种防护 |
| `09-cache-service.js` | Cache Aside 模式 | Cache-Aside 的读透与写失效（先写库、再删缓存） |
| `02-expire.js` | 过期与内存淘汰 | `EXPIRE` / `TTL` / `PERSIST` / `SET ... EX` 的返回值，以及惰性删除与定期删除的观察 |
| `08-pipeline.js` | 生产场景：缓存预热 | 用 Pipeline 批量 `setex` 灌入热点数据，TTL 带随机抖动 |
| `10-idgen.js` | 生产场景：全局 ID 生成器 | `INCR` 生成「前缀 + 日期 + 6 位自增」，首次自增时设 2 天过期 |
| `04-lock.js` | 分布式锁 | `SET NX PX` 加锁、Lua 比对 token 安全释放、旧 token 释放返回 0 |
| `05-rate-limit.js` | 限流 | 固定窗口 / 滑动窗口 / 令牌桶三种限流对比 |
| `06-rank.js` | （基础篇回顾） | ZSet 排行榜 |
| `07-pubsub.js` | （基础篇回顾） | Pub/Sub 发布订阅 |

运行方式见 `redis-demo/README.md`。
