# Redis 基础配套工程

《Redis 基础》的可运行示例，基于官方 `ioredis` 客户端。所有演示 key 统一 `demo:` 前缀、带 TTL；`npm run init` 是唯一造数入口，可反复执行。

## 环境准备

```bash
docker run -d --name redis-demo -p 6379:6379 redis:alpine   # 或本地已有 Redis

cp .env.example .env   # 按需修改 REDIS_HOST / REDIS_PORT / REDIS_PASSWORD
npm install
npm run init           # 清理 demo:* 并写入固定演示数据
```

## 脚本清单

| 命令 | 文件 | 演示什么 |
| --- | --- | --- |
| `npm run init` | `src/init.js` | 清理后写入 products / users / profile / queue / tags / rank 等固定 key，全部 TTL 3600s |
| `npm run types` | `src/01-data-types.js` | 五种数据结构：String 缓存、Hash 对象、List 队列、Set 去重、ZSet 排行榜 |
| `npm run expire` | `src/02-expire.js` | `TTL` / `EXPIRE` / `PERSIST` / `SET EX` / `SET NX EX` 的返回值与到期观察 |
| `npm run cache` | `src/03-cache.js` | Cache Aside 命中与回写，缓存空值防穿透、`SET NX` 互斥锁防击穿、TTL 抖动防雪崩 |
| `npm run lock` | `src/04-lock.js` | `SET NX PX` 加锁、Lua 比对 token 释放、旧 token 释放返回 0 |
| `npm run limit` | `src/05-rate-limit.js` | `INCR` 固定窗口与 ZSet 滑动窗口限流对比 |

每个脚本只清理自己产生的临时 key，`init` 写入的固定数据会保留；想恢复初始状态重跑 `npm run init` 即可。
