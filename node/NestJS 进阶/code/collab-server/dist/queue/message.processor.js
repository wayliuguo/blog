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
var MessageProcessor_1
Object.defineProperty(exports, '__esModule', { value: true })
exports.MessageProcessor = void 0
const common_1 = require('@nestjs/common')
const bull_1 = require('@nestjs/bull')
const redis_module_1 = require('../redis/redis.module')
const presence_service_1 = require('../ws/presence.service')
const room_service_1 = require('../rooms/room.service')
/**
 * 消费者：持久化消息 + 给离线成员塞离线信箱。
 * 消费慢一点没关系 —— 广播链路根本不经过它。
 */
let MessageProcessor = (MessageProcessor_1 = class MessageProcessor {
    constructor(redis, rooms, presence) {
        this.redis = redis
        this.rooms = rooms
        this.presence = presence
        this.logger = new common_1.Logger(MessageProcessor_1.name)
    }
    async handlePersist(job) {
        const msg = job.data
        // 演示重试机制：内容以 boom 开头的消息必失败，attempts=3 会跑满三次
        if (msg.content.startsWith('boom')) {
            throw new Error(`模拟存储故障：job ${job.id} 第 ${job.attemptsMade + 1} 次尝试失败`)
        }
        await this.rooms.appendMessage(msg.roomId, {
            id: job.id,
            from: msg.from,
            fromName: msg.fromName,
            content: msg.content,
            ts: msg.ts
        })
        // 离线信箱：房间成员里当前不在线的，给他们的信箱塞一条待拉取标记
        const memberIds = await this.rooms.getMembers(msg.roomId)
        const offline = memberIds.filter(uid => !this.presence.isOnline(Number(uid)))
        for (const uid of offline) {
            await this.redis.raw.sadd(`mailbox:${uid}`, `${msg.roomId}:${job.id}`)
        }
        this.logger.log(`消息 ${job.id} 已落库，离线投递 ${offline.length} 人（成员 ${memberIds.length}）`)
    }
    /** 队列事件监听：每次失败（含将重试的中间失败）都留痕 */
    onFailed(job, err) {
        this.logger.error(
            `任务 ${job.id}（${job.name}）第 ${job.attemptsMade} 次尝试失败：${err.message}` +
                (job.attemptsMade < (job.opts.attempts ?? 1)
                    ? `，${job.opts.backoff?.delay ?? 0}ms 后重试`
                    : '，已达重试上限，进 failed')
        )
    }
})
exports.MessageProcessor = MessageProcessor
__decorate(
    [
        (0, bull_1.Process)('persist'),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [Object]),
        __metadata('design:returntype', Promise)
    ],
    MessageProcessor.prototype,
    'handlePersist',
    null
)
__decorate(
    [
        (0, bull_1.OnQueueFailed)(),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [Object, Error]),
        __metadata('design:returntype', void 0)
    ],
    MessageProcessor.prototype,
    'onFailed',
    null
)
exports.MessageProcessor =
    MessageProcessor =
    MessageProcessor_1 =
        __decorate(
            [
                (0, bull_1.Processor)('chat-messages'),
                (0, common_1.Injectable)(),
                __metadata('design:paramtypes', [
                    redis_module_1.RedisService,
                    room_service_1.RoomService,
                    presence_service_1.PresenceService
                ])
            ],
            MessageProcessor
        )
