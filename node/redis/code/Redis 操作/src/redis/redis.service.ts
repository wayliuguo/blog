import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import Redis from 'ioredis'
import { REDIS_CLIENT } from './redis.constants'

// 安全释放：比对 value 一致才删，避免误删别人的锁
const releaseScript = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  else
    return 0
  end
`

export interface CacheResult<T> {
    data: T | null
    hit: boolean
}

@Injectable()
export class RedisService implements OnApplicationShutdown {
    constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

    async ping(): Promise<string> {
        return this.redis.ping()
    }

    async get<T>(key: string): Promise<T | null> {
        const raw = await this.redis.get(key)
        return raw === null ? null : (JSON.parse(raw) as T)
    }

    async set<T>(key: string, value: T, ttl = 60): Promise<void> {
        await this.redis.set(key, JSON.stringify(value), 'EX', ttl)
    }

    async del(key: string): Promise<void> {
        await this.redis.del(key)
    }

    // Cache Aside 读：命中直接返回；未命中执行 loader 并回写
    async getOrLoad<T>(key: string, ttl: number, loader: () => Promise<T | null>): Promise<CacheResult<T>> {
        const cached = await this.get<T>(key)
        if (cached !== null) return { data: cached, hit: true }
        const data = await loader()
        if (data !== null) await this.set(key, data, ttl)
        return { data, hit: false }
    }

    // 加锁：SET NX EX 一条命令完成「不存在才写入 + 过期」
    async lock(key: string, ttl = 10): Promise<string | null> {
        const token = randomUUID()
        const ok = await this.redis.set(`lock:${key}`, token, 'EX', ttl, 'NX')
        return ok === 'OK' ? token : null
    }

    // 解锁：Lua 比对 token，防止业务超时后删掉别人的锁
    async unlock(key: string, token: string): Promise<boolean> {
        const released = await this.redis.eval(releaseScript, 1, `lock:${key}`, token)
        return Number(released) === 1
    }

    // ZSet 滑动窗口限流：返回 true 表示放行
    async slidingWindow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
        const now = Date.now()
        const zkey = `limit:${key}`
        const member = `${now}-${randomUUID()}`
        await this.redis.zadd(zkey, now, member)
        await this.redis.zremrangebyscore(zkey, 0, now - windowSeconds * 1000)
        await this.redis.expire(zkey, windowSeconds)
        if ((await this.redis.zcard(zkey)) <= limit) return true
        await this.redis.zrem(zkey, member)
        return false
    }

    onApplicationShutdown(): void {
        this.redis.quit().catch(() => undefined)
    }
}
