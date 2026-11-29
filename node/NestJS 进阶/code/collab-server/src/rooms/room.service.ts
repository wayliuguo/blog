import { Injectable } from '@nestjs/common'
import { RedisService } from '../redis/redis.module'

export interface RoomMeta {
    id: string
    name: string
    ownerId: number
    isTemp: boolean
    createdAt: string
}

export interface RoomFull {
    meta: RoomMeta
    members: string[]
    onlineCount: number
    /** 本次结果是否来自 Redis 缓存 */
    cached: boolean
}

/**
 * 房间域：源数据全部在 Redis（meta 哈希 + 成员集合），
 * 「聚合视图」（meta + 成员 + 在线数）走 60s 缓存，成员变动时主动失效 —— 第 4 篇的主角。
 */
@Injectable()
export class RoomService {
    constructor(private readonly redis: RedisService) {}

    private metaKey(id: string): string {
        return `room:${id}:meta`
    }
    private membersKey(id: string): string {
        return `room:${id}:members`
    }
    private cacheKey(id: string): string {
        return `cache:room:${id}:full`
    }

    /** 创建房间（自动分配自增 ID） */
    async create(name: string, ownerId: number, isTemp = false): Promise<RoomMeta> {
        const id = String(await this.redis.incr('rooms:seq'))
        const meta: RoomMeta = {
            id,
            name,
            ownerId,
            isTemp,
            createdAt: new Date().toISOString()
        }
        await this.redis.raw.hset(this.metaKey(id), { ...meta, isTemp: String(isTemp) })
        await this.redis.raw.sadd('rooms:all', id)
        return meta
    }

    async getMeta(id: string): Promise<RoomMeta | null> {
        const raw = await this.redis.raw.hgetall(this.metaKey(id))
        if (!raw.id) return null
        return {
            id: raw.id,
            name: raw.name,
            ownerId: Number(raw.ownerId),
            isTemp: raw.isTemp === 'true',
            createdAt: raw.createdAt
        }
    }

    async addMember(id: string, userId: number): Promise<void> {
        await this.redis.raw.sadd(this.membersKey(id), String(userId))
        await this.invalidate(id) // 写路径失效：成员一变，聚合缓存立刻作废
    }

    async removeMember(id: string, userId: number): Promise<void> {
        await this.redis.raw.srem(this.membersKey(id), String(userId))
        await this.invalidate(id)
    }

    /**
     * 聚合视图：meta + 全部成员 + 在线数。
     * Cache Aside —— 先读缓存；未命中回源组装，再写回（TTL 60s 兜底）。
     */
    async getFull(id: string): Promise<RoomFull | null> {
        const cached = await this.redis.raw.get(this.cacheKey(id))
        if (cached) return { ...JSON.parse(cached), cached: true }

        const meta = await this.getMeta(id)
        if (!meta) return null
        const memberIds = await this.redis.raw.smembers(this.membersKey(id))
        const full: RoomFull = {
            meta,
            members: memberIds,
            onlineCount: memberIds.filter(uid => Number(uid) > 0).length, // 占位，gateway 注入真实在线交集
            cached: false
        }
        await this.redis.raw.set(this.cacheKey(id), JSON.stringify(full), 'EX', 60)
        return full
    }

    /** 写路径失效（也可被 TTL 兜底） */
    async invalidate(id: string): Promise<void> {
        await this.redis.raw.del(this.cacheKey(id))
    }

    async listIds(): Promise<string[]> {
        return this.redis.raw.smembers('rooms:all')
    }

    /** 房间全部成员 ID（字符串形式） */
    async getMembers(id: string): Promise<string[]> {
        return this.redis.raw.smembers(this.membersKey(id))
    }

    /** 临时房间且无人时删除（第 2 篇定时任务调用） */
    async removeIfEmptyTemp(id: string): Promise<boolean> {
        const meta = await this.getMeta(id)
        if (!meta?.isTemp) return false
        if ((await this.redis.raw.scard(this.membersKey(id))) > 0) return false
        await this.redis.raw.del(this.metaKey(id), this.membersKey(id), this.cacheKey(id))
        await this.redis.raw.srem('rooms:all', id)
        return true
    }

    /** 房间消息持久化列表（第 3 篇队列消费后写入） */
    async appendMessage(id: string, message: Record<string, unknown>): Promise<void> {
        await this.redis.raw.lpush(`room:${id}:messages`, JSON.stringify(message))
        await this.redis.raw.ltrim(`room:${id}:messages`, 0, 99) // 只保留最近 100 条
    }

    async readMessages(id: string, limit = 20): Promise<unknown[]> {
        const raw = await this.redis.raw.lrange(`room:${id}:messages`, 0, limit - 1)
        return raw.map(s => JSON.parse(s))
    }
}
