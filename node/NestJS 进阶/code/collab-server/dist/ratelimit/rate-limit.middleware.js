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
exports.RoomCreateRateLimitMiddleware = void 0
const common_1 = require('@nestjs/common')
const rate_limit_service_1 = require('./rate-limit.service')
/**
 * HTTP 侧限流（第 5 篇）：建房接口 POST /rooms 按 IP 固定窗口 10 秒 5 次，
 * 超限直接 429。与 WS 消息限流共用 RateLimitService 的同一个实现。
 */
let RoomCreateRateLimitMiddleware = class RoomCreateRateLimitMiddleware {
    constructor(rateLimit) {
        this.rateLimit = rateLimit
    }
    async use(req, res, next) {
        if (req.method !== 'POST') return next() // 只限流建房，GET 一律放行
        const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
        const result = await this.rateLimit.consume(`http-room:${ip}`, 5, 10_000)
        res.setHeader('X-RateLimit-Limit', result.limit)
        res.setHeader('X-RateLimit-Remaining', result.remaining)
        if (!result.allowed) {
            res.status(429).json({
                message: `建房间太频繁了，${Math.ceil(result.resetMs / 1000)} 秒后再试`,
                retryAfterMs: result.resetMs
            })
            return
        }
        next()
    }
}
exports.RoomCreateRateLimitMiddleware = RoomCreateRateLimitMiddleware
exports.RoomCreateRateLimitMiddleware = RoomCreateRateLimitMiddleware = __decorate(
    [(0, common_1.Injectable)(), __metadata('design:paramtypes', [rate_limit_service_1.RateLimitService])],
    RoomCreateRateLimitMiddleware
)
