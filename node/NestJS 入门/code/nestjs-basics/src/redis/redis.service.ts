import { Inject, Injectable } from '@nestjs/common'
import Redis from 'ioredis'

// 封装 ioredis：业务代码只依赖 RedisService，不直接摸客户端——
// 将来换连接方式（哨兵/集群）只改这里
@Injectable()
export class RedisService {
    constructor(@Inject('REDIS_CLIENT') private readonly client: Redis) {}

    // 缓存写入：SET key value EX ttl —— 原子带 TTL，不用 SETEX
    async setCache(key: string, value: unknown, ttlSeconds: number): Promise<void> {
        await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds)
    }

    async getCache<T>(key: string): Promise<T | null> {
        const raw = await this.client.get(key)
        return raw ? (JSON.parse(raw) as T) : null
    }

    // Cache Aside 模板的读路径：先查缓存，miss 返回 null 让调用方回源数据库
    async getOrLoad<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
        const hit = await this.getCache<T>(key)
        if (hit !== null) return hit
        const fresh = await loader()
        await this.setCache(key, fresh, ttlSeconds)
        return fresh
    }

    // 固定窗口限流：INCR 计数 + 首次设置过期，原子且不依赖时钟
    async hitRateLimit(key: string, windowSec: number, max: number): Promise<{ allowed: boolean; current: number }> {
        const current = await this.client.incr(key)
        if (current === 1) await this.client.expire(key, windowSec)
        return { allowed: current <= max, current }
    }

    async del(key: string): Promise<void> {
        await this.client.del(key)
    }

    // 应用关闭时归还连接（配合 onApplicationShutdown）
    async close(): Promise<void> {
        await this.client.quit()
    }
}
