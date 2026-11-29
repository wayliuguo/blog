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
exports.RoomCreateRateLimitGuard = void 0
const common_1 = require('@nestjs/common')
const rate_limit_service_1 = require('./rate-limit.service')
/**
 * 建房接口限流守卫（第 5 篇）：POST /rooms 按 IP 固定窗口 10 秒 5 次。
 * 用 Nest 的 Guard 抽象而不是 Express 中间件 —— Guard 在 Express / Fastify
 * 两个平台行为完全一致；Express 风格的 res.status()/res.json() 在 Fastify
 * 下不存在（会抛 TypeError 变 500），这是换平台的经典迁移坑（详见 Fastify 篇）。
 */
let RoomCreateRateLimitGuard = class RoomCreateRateLimitGuard {
    constructor(rateLimit) {
        this.rateLimit = rateLimit
    }
    async canActivate(context) {
        const req = context.switchToHttp().getRequest()
        if (req.method !== 'POST') return true // 只限流建房，GET 一律放行
        const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown'
        const result = await this.rateLimit.consume(`http-room:${ip}`, 5, 10_000)
        if (!result.allowed) {
            throw new common_1.HttpException(`建房间太频繁了，${Math.ceil(result.resetMs / 1000)} 秒后再试`, 429)
        }
        return true
    }
}
exports.RoomCreateRateLimitGuard = RoomCreateRateLimitGuard
exports.RoomCreateRateLimitGuard = RoomCreateRateLimitGuard = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [rate_limit_service_1.RateLimitService])],
    RoomCreateRateLimitGuard
)
