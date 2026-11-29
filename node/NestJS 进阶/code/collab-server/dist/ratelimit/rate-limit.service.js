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
exports.RateLimitService = void 0
const common_1 = require('@nestjs/common')
const redis_module_1 = require('../redis/redis.module')
/**
 * Redis 固定窗口限流：key 按窗口起点切片（rl:{key}:{windowStart}），
 * 第一次 INCR 时给 key 设窗口时长 + 1s 的过期，窗口滚走后旧计数自动消失。
 * 第 5 篇的主角：WS 消息与 HTTP 接口共用这一个实现。
 */
let RateLimitService = class RateLimitService {
    constructor(redis) {
        this.redis = redis
    }
    async consume(key, limit, windowMs) {
        const now = Date.now()
        const windowStart = Math.floor(now / windowMs) * windowMs
        const bucketKey = `rl:${key}:${windowStart}`
        const count = await this.redis.raw.incr(bucketKey)
        if (count === 1) {
            await this.redis.raw.pexpire(bucketKey, windowMs + 1000)
        }
        return {
            allowed: count <= limit,
            remaining: Math.max(0, limit - count),
            limit,
            resetMs: windowStart + windowMs - now
        }
    }
}
exports.RateLimitService = RateLimitService
exports.RateLimitService = RateLimitService = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [redis_module_1.RedisService])],
    RateLimitService
)
