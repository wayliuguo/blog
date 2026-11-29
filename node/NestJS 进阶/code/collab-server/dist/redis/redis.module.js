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
var __importDefault =
    (this && this.__importDefault) ||
    function (mod) {
        return mod && mod.__esModule ? mod : { default: mod }
    }
Object.defineProperty(exports, '__esModule', { value: true })
exports.RedisModule = exports.RedisService = void 0
const common_1 = require('@nestjs/common')
const ioredis_1 = __importDefault(require('ioredis'))
/**
 * 全站唯一的 Redis 客户端封装。
 * 缓存（第 4 篇）、限流（第 5 篇）、队列（第 3 篇，经 BullModule）都走这一个连接配置。
 */
let RedisService = class RedisService {
    constructor() {
        // 部署篇改造：连接信息全部走环境变量 + 默认值（见 .env.example）
        this.client = new ioredis_1.default({
            host: process.env.REDIS_HOST ?? '127.0.0.1',
            port: Number(process.env.REDIS_PORT ?? 6379),
            password: process.env.REDIS_PASSWORD ?? 'redis123'
        })
    }
    /** 拿原始客户端：计数、集合、过期等高级命令直接用它 */
    get raw() {
        return this.client
    }
    /** 自增序号（房间 ID 用） */
    async incr(key) {
        return this.client.incr(key)
    }
}
exports.RedisService = RedisService
exports.RedisService = RedisService = __decorate([(0, common_1.Injectable)()], RedisService)
let RedisModule = class RedisModule {}
exports.RedisModule = RedisModule
exports.RedisModule = RedisModule = __decorate(
    [
        (0, common_1.Global)(),
        (0, common_1.Module)({
            providers: [RedisService],
            exports: [RedisService]
        })
    ],
    RedisModule
)
