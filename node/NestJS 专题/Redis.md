# Redis

| 落点 | 用途 |
| --- | --- |
| 本篇 | 五种结构演示、分布式锁 |
| 缓存模块 | 存储层 |
| BullMQ | 队列 |
| 认证 | 双 Token 会话 |

全工程共用**一个 ioredis 连接**；本篇讲连接怎么管、五种结构怎么用、锁怎么做。

## 连接管理：自定义 Provider 造 ioredis 单例

不用 `@nestjs/ioredis` 封装库，直接用自定义 Provider 的**工厂形式**创建 ioredis 实例——依赖清晰、没有中间层：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis.module.ts`

```ts
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisController } from './redis.controller';
import { RedisControllerService } from './redis-controller.service';
import { RedisService } from './redis.service';

// 自定义 Provider 用工厂创建 ioredis 实例：业务代码只依赖 RedisService，不直接碰 ioredis 构造
@Global()
@Module({
  controllers: [RedisController],
  providers: [
    RedisControllerService,
    {
      provide: 'REDIS_CLIENT',
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis({
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          lazyConnect: false,
          maxRetriesPerRequest: 2,
        }),
    },
    RedisService,
  ],
  exports: [RedisService, 'REDIS_CLIENT'],
})
export class RedisModule {}
```

`@Global` 让其他模块不用 import RedisModule 就能注入 `RedisService`——缓存、队列、认证三个模块都直接用了这个连接。

业务代码拿到的不是裸 ioredis，而是薄封装的 `RedisService`（保留 `client` 引用 + 模块销毁时优雅退出）：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis.service.ts`

```ts
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

// ioredis 单例：全项目共用一个连接池，模块销毁时优雅退出
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(
    @Inject('REDIS_CLIENT') client: Redis,
    private readonly config: ConfigService,
  ) {
    this.client = client;
    this.config = config; // 保留引用便于文档展示配置来源
  }

  async onModuleDestroy() {
    await this.client.quit();
  }
}
```

## 五种结构：每个结构一个真实读写链

五种结构的演示代码集中在 `RedisControllerService`，每种结构对应「写 → 读 → 回读统计」的完整链路，接口路径是 `GET /redis/{string,hash,list,set,zset}`，逐一实测。

### String：单值缓存与 TTL

`set` 带 `EX` 过期秒数一步到位，`get` 读值、`ttl` 查剩余存活时间：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
async stringDemo() {
  const key = 'topics:string';
  await this.redis.client.set(key, 'hello nest-gateway', 'EX', 120);
  const value = await this.redis.client.get(key);
  const ttl = await this.redis.client.ttl(key);
  return { key, value, ttl };
}
```

```bash
curl http://localhost:3001/redis/string
```

```
{"code":0,"data":{"key":"topics:string","value":"hello nest-gateway","ttl":120},"message":"success"}
```

`ttl` 返回的是**剩余**秒数——写进去时是 120，随时间流逝递减，到 0 键被自动删除。这就是缓存 TTL 的底层形态。

### Hash：对象的字段级读写

`hset` 一次写对象的多个字段，`hgetall` 整体读回、`hlen` 数字段个数：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
async hashDemo() {
  const key = 'topics:hash:user:1';
  await this.redis.client.hset(key, {
    name: '张三',
    device: 'iOS',
    loginAt: String(Date.now()),
  });
  const fields = await this.redis.client.hgetall(key);
  const len = await this.redis.client.hlen(key);
  return { key, fields, fieldCount: len };
}
```

```bash
curl http://localhost:3001/redis/hash
```

```
{"code":0,"data":{"key":"topics:hash:user:1","fields":{"name":"张三","device":"iOS","loginAt":"1796279080298"},"fieldCount":3},"message":"success"}
```

### List：最近 N 条流水

`lpush` 从左侧塞入新记录，`lrange 0 4` 取最近 5 条，`llen` 看总长：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
async listDemo() {
  const key = 'topics:list:pay-log';
  await this.redis.client.lpush(key, `pay-${Date.now()}`);
  const items = await this.redis.client.lrange(key, 0, 4);
  const len = await this.redis.client.llen(key);
  return { key, recent: items, total: len };
}
```

```bash
curl http://localhost:3001/redis/list
```

```
{"code":0,"data":{"key":"topics:list:pay-log","recent":["pay-1796279080522","pay-1796218177309","pay-1796213170114"],"total":3},"message":"success"}
```

`recent` 按时间**倒序**——`lpush` 的语义就是最新的排最前。这个键是累计的：每打一次接口追加一条，`total` 递增；生产里同样的套路配合 `ltrim` 只保留最近 N 条，List 永不无限膨胀。

### Set：去重集合

`sadd` 加成员（重复添加自动去重）、`srem` 删人、`smembers` 列全体、`scard` 数人头：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
async setDemo() {
  const key = 'topics:set:online';
  await this.redis.client.sadd(key, 'user:1', 'user:2', 'user:3');
  await this.redis.client.srem(key, 'user:2');
  const members = await this.redis.client.smembers(key);
  const count = await this.redis.client.scard(key);
  return { key, members, count };
}
```

```bash
curl http://localhost:3001/redis/set
```

```
{"code":0,"data":{"key":"topics:set:online","members":["user:1","user:3"],"count":2},"message":"success"}
```

`sadd` 加了 3 人、`srem` 删掉 `user:2`，剩 2 人——去重集合的在线名单场景：同一用户重复上线不会产生重复记录。

### ZSet：带分数的 Top N

`zadd` 按分数写入成员，`zrevrange 0 2 WITHSCORES` 取分数降序前 3 名：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
async zsetDemo() {
  const key = 'topics:zset:ranking';
  await this.redis.client.zadd(
    key,
    95,
    'product:2',
    88,
    'product:1',
    92,
    'product:3',
  );
  const top = await this.redis.client.zrevrange(key, 0, 2, 'WITHSCORES');
  return { key, top };
}
```

```bash
curl http://localhost:3001/redis/zset
```

```
{"code":0,"data":{"key":"topics:zset:ranking","top":["product:2","95","product:3","92","product:1","88"]},"message":"success"}
```

`top` 里成员与分数**交替出现**——这是 `WITHSCORES` 的返回格式：95/92/88 对应 product:2/3/1 的降序排行。

### 结构选型速查

键名统一 `topics:` 前缀（多应用共用 Redis 时按前缀隔离）：

| 结构 | 命令组合 | 演示场景 | 什么时候用它 |
| --- | --- | --- | --- |
| String | `set` + `get` + `ttl` | 订单详情缓存 | 单值缓存 / 计数器，最通用 |
| Hash | `hset` + `hgetall` + `hlen` | 用户会话信息 | 同一对象的多个字段，可单字段读写 |
| List | `lpush` + `lrange` + `llen` | 支付流水最近 N 条 | 有序追加、只关心最近 N 条的场景 |
| Set | `sadd` + `srem` + `smembers` + `scard` | 在线用户集合 | 去重集合、交并差运算 |
| ZSet | `zadd` + `zrevrange` | 商品销量排行 | 带分数排序、Top N 查询 |

字符串和 Hash 的边界最容易混：整个对象一次读写用 String 存 JSON，但要**按字段更新**（比如只刷 `lastRefreshAt`）就用 Hash。认证篇的会话存储选的就是 Hash。

## 分布式锁：SET NX EX + Lua 释放

锁的完整实现长这样——加锁、互斥验证、安全释放三步一次演示完：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis-controller.service.ts`（运行：`pnpm start`）

```ts
// 分布式锁：SET NX EX 原子加锁 + Lua 原子释放
// 演示闭环：① 第一次加锁成功 → ② 锁未释放时第二次加锁被 NX 互斥（返回 null）
// → ③ Lua 脚本「比对持有者 + 删除」原子释放，三步对应实测输出的三个字段
async lockDemo() {
  const key = 'topics:lock:demo';
  const token = `${Date.now()}-${Math.random()}`;
  const ok = await this.redis.client.set(key, token, 'EX', 10, 'NX');
  if (!ok) throw new LockedException(key);

  // 第二次加锁必然失败（锁还在），演示互斥
  const second = await this.redis.client.set(key, 'another', 'EX', 10, 'NX');

  // 用 Lua 脚本保证「判断持有者 + 删除」原子性，避免误删别人的锁
  const releaseScript = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
  await this.redis.client.eval(releaseScript, 1, key, token);

  return { acquired: true, secondAttempt: second, released: true };
}
```

锁的三个要件逐条对应上面的三步：

1. **`SET NX EX` 一条命令原子加锁**——`NX` 保证只在没有键时设置（互斥），`EX 10` 设置过期时间（持锁者崩溃后锁能自动释放，不会死锁）；
2. **锁值用随机 token**——释放时校验是不是自己加的锁；
3. **Lua 脚本原子释放**——「get 比对 + del 删除」两步如果分开执行，比对通过后锁恰好过期、被别人拿走，del 就会误删别人的锁。

锁值 token 与过期时间是防死锁 + 防误删的黄金组合，缺一不可。

加锁失败抛自定义异常：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/redis/redis.errors.ts`

```ts
import { HttpException } from '@nestjs/common';

export class LockedException extends HttpException {
  constructor(key: string) {
    super({ code: 423, message: `资源被锁定: ${key}` }, 423);
  }
}
```

实测完整闭环——第一次 `SET NX` 成功、第二次互斥失败返回 `null`、Lua 释放成功：

```bash
curl -X POST http://localhost:3001/redis/lock
```

```
{"code":0,"data":{"acquired":true,"secondAttempt":null,"released":true},"message":"success"}
```

数据库篇的下单接口用的是同一套锁逻辑（`topics:lock:order:{productId}`），高并发下抢不到锁直接返回 423——这正是 `LockedException` 在订单流里的复用。
