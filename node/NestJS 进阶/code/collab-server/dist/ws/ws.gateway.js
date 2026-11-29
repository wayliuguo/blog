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
var __param =
    (this && this.__param) ||
    function (paramIndex, decorator) {
        return function (target, key) {
            decorator(target, key, paramIndex)
        }
    }
var ChatGateway_1
Object.defineProperty(exports, '__esModule', { value: true })
exports.ChatGateway = void 0
const common_1 = require('@nestjs/common')
const websockets_1 = require('@nestjs/websockets')
const socket_io_1 = require('socket.io')
const auth_module_1 = require('../auth/auth.module')
const presence_service_1 = require('./presence.service')
const notify_module_1 = require('../notify/notify.module')
const room_service_1 = require('../rooms/room.service')
const rate_limit_service_1 = require('../ratelimit/rate-limit.service')
const message_queue_service_1 = require('../queue/message-queue.service')
const class_validator_1 = require('class-validator')
// ====== WS 侧消息限流（第 5 篇接入）：每个用户 10 秒最多发 8 条 ======
const WS_MESSAGE_LIMIT = 8
const WS_MESSAGE_WINDOW = 10_000
class JoinRoomDto {}
__decorate(
    [(0, class_validator_1.IsString)(), (0, class_validator_1.MaxLength)(32), __metadata('design:type', String)],
    JoinRoomDto.prototype,
    'room',
    void 0
)
class ChatMessageDto {}
__decorate(
    [(0, class_validator_1.IsString)(), (0, class_validator_1.MaxLength)(64), __metadata('design:type', String)],
    ChatMessageDto.prototype,
    'room',
    void 0
)
__decorate(
    [(0, class_validator_1.IsString)(), (0, class_validator_1.MaxLength)(500), __metadata('design:type', String)],
    ChatMessageDto.prototype,
    'content',
    void 0
)
/**
 * 实时协作网关。
 * 连接时验 JWT（坏 token 直接踢）；join/message/private 三类事件；
 * message = 同步广播（走 NotificationService）+ 异步入队（第 3 篇）。
 */
let ChatGateway = (ChatGateway_1 = class ChatGateway {
    constructor(tokenService, presence, notification, rooms, rateLimit, messageQueue) {
        this.tokenService = tokenService
        this.presence = presence
        this.notification = notification
        this.rooms = rooms
        this.rateLimit = rateLimit
        this.messageQueue = messageQueue
        this.logger = new common_1.Logger(ChatGateway_1.name)
    }
    /** 把 server 交给 NotificationService，HTTP/定时任务才能广播 */
    afterInit(server) {
        this.notification.setServer(server)
        this.logger.log('网关初始化完成，NotificationService 已接管 server')
    }
    async handleConnection(client) {
        try {
            const token = client.handshake.auth?.token
            if (!token) throw new Error('缺少 token')
            const user = this.tokenService.verify(token)
            client.data.user = { id: user.sub, name: user.name }
        } catch {
            this.logger.warn(`连接 ${client.id} 鉴权失败，踢下线`)
            client.emit('authError', 'token 无效或缺失')
            client.disconnect(true)
            return
        }
        this.presence.add(client.data.user.id, client.id)
        this.notification.emitAll('presence:online', {
            userId: client.data.user.id,
            onlineCount: this.presence.onlineCount()
        })
        this.logger.log(`用户 ${client.data.user.name}(${client.data.user.id}) 上线，socket=${client.id}`)
    }
    async handleDisconnect(client) {
        const userId = this.presence.remove(client.id)
        if (userId === null) return // 鉴权失败被踢的连接，不在 presence 里
        this.notification.emitAll('presence:offline', { userId, onlineCount: this.presence.onlineCount() })
        this.logger.log(`用户 ${userId} 离线`)
    }
    /** 进房间：socket.io 房间 + Redis 成员集合（源数据）+ 缓存失效（第 4 篇） */
    async handleJoin(client, dto) {
        const roomId = dto.room
        client.join(`room:${roomId}`)
        await this.rooms.addMember(roomId, client.data.user.id)
        this.notification.emitRoom(`room:${roomId}`, 'user:joined', {
            userId: client.data.user.id,
            name: client.data.user.name
        })
        return { event: 'joined', data: { room: roomId } }
    }
    /** 发消息：限流 → 同步广播 → 异步入队（持久化 + 离线投递） */
    async handleMessage(client, dto) {
        const limit = await this.rateLimit.consume(`ws-msg:${client.data.user.id}`, WS_MESSAGE_LIMIT, WS_MESSAGE_WINDOW)
        if (!limit.allowed) {
            this.logger.warn(`用户 ${client.data.user.id} 触发消息限流`)
            client.emit('rateLimited', { retryAfterMs: limit.resetMs, limit: limit.limit })
            return { event: 'rejected', data: { reason: 'rate-limited' } }
        }
        const msg = {
            roomId: dto.room,
            from: client.data.user.id,
            fromName: client.data.user.name,
            content: dto.content,
            ts: Date.now()
        }
        this.notification.emitRoom(`room:${dto.room}`, 'message', { ...msg, id: 'pending' })
        await this.messageQueue.enqueuePersist(msg) // 异步链路，失败不影响广播
        return { event: 'sent', data: { room: dto.room } }
    }
    /** 私信：定向投递给目标用户的全部活跃 socket */
    handlePrivate(client, payload) {
        for (const socketId of this.socketIdsOf(payload.to)) {
            this.server.to(socketId).emit('private', {
                from: client.data.user.id,
                fromName: client.data.user.name,
                content: payload.content
            })
        }
        return { event: 'sent', data: { to: payload.to } }
    }
    socketIdsOf(userId) {
        return this.presence.socketIdsOf(userId)
    }
})
exports.ChatGateway = ChatGateway
__decorate(
    [(0, websockets_1.WebSocketServer)(), __metadata('design:type', socket_io_1.Server)],
    ChatGateway.prototype,
    'server',
    void 0
)
__decorate(
    [
        (0, websockets_1.SubscribeMessage)('join'),
        __param(0, (0, websockets_1.ConnectedSocket)()),
        __param(1, (0, websockets_1.MessageBody)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [socket_io_1.Socket, JoinRoomDto]),
        __metadata('design:returntype', Promise)
    ],
    ChatGateway.prototype,
    'handleJoin',
    null
)
__decorate(
    [
        (0, websockets_1.SubscribeMessage)('message'),
        __param(0, (0, websockets_1.ConnectedSocket)()),
        __param(1, (0, websockets_1.MessageBody)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [socket_io_1.Socket, ChatMessageDto]),
        __metadata('design:returntype', Promise)
    ],
    ChatGateway.prototype,
    'handleMessage',
    null
)
__decorate(
    [
        (0, websockets_1.SubscribeMessage)('private'),
        __param(0, (0, websockets_1.ConnectedSocket)()),
        __param(1, (0, websockets_1.MessageBody)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [socket_io_1.Socket, Object]),
        __metadata('design:returntype', void 0)
    ],
    ChatGateway.prototype,
    'handlePrivate',
    null
)
exports.ChatGateway =
    ChatGateway =
    ChatGateway_1 =
        __decorate(
            [
                (0, websockets_1.WebSocketGateway)({ cors: { origin: '*' } }),
                __metadata('design:paramtypes', [
                    auth_module_1.TokenService,
                    presence_service_1.PresenceService,
                    notify_module_1.NotificationService,
                    room_service_1.RoomService,
                    rate_limit_service_1.RateLimitService,
                    message_queue_service_1.MessageQueueService
                ])
            ],
            ChatGateway
        )
