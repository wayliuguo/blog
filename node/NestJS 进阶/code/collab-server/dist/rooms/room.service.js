'use strict'
var __decorate =
    (this && this.__decorate) ||
    function (decorators, target, key, desc) {
        var c = arguments.length,
            r = c < 3 ? target : desc === null ? (desc = Object.getOwnPropertyDescriptor(target, key)) : desc,
            d
        if (typeof Reflect === 'object' && typeof Reflect.decorate === 'function')
            r = Reflect.decorate(decorators, target, key, desc)
        else
            for (var i = decorators.length - 1; i >= 0; i--)
                if ((d = decorators[i])) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r
        return c > 3 && r && Object.defineProperty(target, key, r), r
    }
var __metadata =
    (this && this.__metadata) ||
    function (k, v) {
        if (typeof Reflect === 'object' && typeof Reflect.metadata === 'function') return Reflect.metadata(k, v)
    }
Object.defineProperty(exports, '__esModule', { value: true })
exports.RoomService = void 0
const common_1 = require('@nestjs/common')
const redis_module_1 = require('../redis/redis.module')
/**
 * 房间域：源数据全部在 Redis（meta 哈希 + 成员集合），
 * 「聚合视图」（meta + 成员 + 在线数）走 60s 缓存，成员变动时主动失效 —— 第 4 篇的主角。
 */
let RoomService = class RoomService {
    constructor(redis) {
        this.redis = redis
    }
    metaKey(id) {
        return `room:${id}:meta`
    }
    membersKey(id) {
        return `room:${id}:members`
    }
    cacheKey(id) {
        return `cache:room:${id}:full`
    }
    /** 创建房间（自动分配自增 ID） */
    async create(name, ownerId, isTemp = false) {
        const id = String(await this.redis.incr('rooms:seq'))
        const meta = {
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
    async getMeta(id) {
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
    async addMember(id, userId) {
        await this.redis.raw.sadd(this.membersKey(id), String(userId))
        await this.invalidate(id) // 写路径失效：成员一变，聚合缓存立刻作废
    }
    async removeMember(id, userId) {
        await this.redis.raw.srem(this.membersKey(id), String(userId))
        await this.invalidate(id)
    }
    /**
     * 聚合视图：meta + 全部成员 + 在线数。
     * Cache Aside —— 先读缓存；未命中回源组装，再写回（TTL 60s 兜底）。
     */
    async getFull(id) {
        const cached = await this.redis.raw.get(this.cacheKey(id))
        if (cached) return { ...JSON.parse(cached), cached: true }
        const meta = await this.getMeta(id)
        if (!meta) return null
        const memberIds = await this.redis.raw.smembers(this.membersKey(id))
        const full = {
            meta,
            members: memberIds,
            onlineCount: memberIds.filter(uid => Number(uid) > 0).length, // 占位，gateway 注入真实在线交集
            cached: false
        }
        await this.redis.raw.set(this.cacheKey(id), JSON.stringify(full), 'EX', 60)
        return full
    }
    /** 写路径失效（也可被 TTL 兜底） */
    async invalidate(id) {
        await this.redis.raw.del(this.cacheKey(id))
    }
    async listIds() {
        return this.redis.raw.smembers('rooms:all')
    }
    /** 房间全部成员 ID（字符串形式） */
    async getMembers(id) {
        return this.redis.raw.smembers(this.membersKey(id))
    }
    /** 临时房间且无人时删除（第 2 篇定时任务调用） */
    async removeIfEmptyTemp(id) {
        const meta = await this.getMeta(id)
        if (!meta?.isTemp) return false
        if ((await this.redis.raw.scard(this.membersKey(id))) > 0) return false
        await this.redis.raw.del(this.metaKey(id), this.membersKey(id), this.cacheKey(id))
        await this.redis.raw.srem('rooms:all', id)
        return true
    }
    /** 房间消息持久化列表（第 3 篇队列消费后写入） */
    async appendMessage(id, message) {
        await this.redis.raw.lpush(`room:${id}:messages`, JSON.stringify(message))
        await this.redis.raw.ltrim(`room:${id}:messages`, 0, 99) // 只保留最近 100 条
    }
    async readMessages(id, limit = 20) {
        const raw = await this.redis.raw.lrange(`room:${id}:messages`, 0, limit - 1)
        return raw.map(s => JSON.parse(s))
    }
}
exports.RoomService = RoomService
exports.RoomService = RoomService = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [redis_module_1.RedisService])],
    RoomService
)
