import { Logger } from '@nestjs/common'
import {
    ConnectedSocket,
    MessageBody,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnGatewayInit,
    SubscribeMessage,
    WebSocketGateway,
    WebSocketServer
} from '@nestjs/websockets'
import { Server, Socket } from 'socket.io'
import { TokenService, TokenPayload } from '../auth/auth.module'
import { PresenceService } from './presence.service'
import { NotificationService } from '../notify/notify.module'
import { RoomService } from '../rooms/room.service'
import { RateLimitService } from '../ratelimit/rate-limit.service'
import { MessageQueueService, ChatMessage } from '../queue/message-queue.service'
import { IsString, MaxLength } from 'class-validator'

// ====== WS 侧消息限流（第 5 篇接入）：每个用户 10 秒最多发 8 条 ======
const WS_MESSAGE_LIMIT = 8
const WS_MESSAGE_WINDOW = 10_000

class JoinRoomDto {
    @IsString()
    @MaxLength(32)
    room: string
}

class ChatMessageDto {
    @IsString()
    @MaxLength(64)
    room: string

    @IsString()
    @MaxLength(500)
    content: string
}

/**
 * 实时协作网关。
 * 连接时验 JWT（坏 token 直接踢）；join/message/private 三类事件；
 * message = 同步广播（走 NotificationService）+ 异步入队（第 3 篇）。
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server

    private readonly logger = new Logger(ChatGateway.name)

    constructor(
        private readonly tokenService: TokenService,
        private readonly presence: PresenceService,
        private readonly notification: NotificationService,
        private readonly rooms: RoomService,
        private readonly rateLimit: RateLimitService,
        private readonly messageQueue: MessageQueueService
    ) {}

    /** 把 server 交给 NotificationService，HTTP/定时任务才能广播 */
    afterInit(server: Server): void {
        this.notification.setServer(server)
        this.logger.log('网关初始化完成，NotificationService 已接管 server')
    }

    async handleConnection(client: Socket): Promise<void> {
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

    async handleDisconnect(client: Socket): Promise<void> {
        const userId = this.presence.remove(client.id)
        if (userId === null) return // 鉴权失败被踢的连接，不在 presence 里
        this.notification.emitAll('presence:offline', { userId, onlineCount: this.presence.onlineCount() })
        this.logger.log(`用户 ${userId} 离线`)
    }

    /** 进房间：socket.io 房间 + Redis 成员集合（源数据）+ 缓存失效（第 4 篇） */
    @SubscribeMessage('join')
    async handleJoin(@ConnectedSocket() client: Socket, @MessageBody() dto: JoinRoomDto) {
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
    @SubscribeMessage('message')
    async handleMessage(@ConnectedSocket() client: Socket, @MessageBody() dto: ChatMessageDto) {
        const limit = await this.rateLimit.consume(`ws-msg:${client.data.user.id}`, WS_MESSAGE_LIMIT, WS_MESSAGE_WINDOW)
        if (!limit.allowed) {
            this.logger.warn(`用户 ${client.data.user.id} 触发消息限流`)
            client.emit('rateLimited', { retryAfterMs: limit.resetMs, limit: limit.limit })
            return { event: 'rejected', data: { reason: 'rate-limited' } }
        }

        const msg: ChatMessage = {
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
    @SubscribeMessage('private')
    handlePrivate(@ConnectedSocket() client: Socket, @MessageBody() payload: { to: number; content: string }) {
        for (const socketId of this.socketIdsOf(payload.to)) {
            this.server.to(socketId).emit('private', {
                from: client.data.user.id,
                fromName: client.data.user.name,
                content: payload.content
            })
        }
        return { event: 'sent', data: { to: payload.to } }
    }

    private socketIdsOf(userId: number): string[] {
        return this.presence.socketIdsOf(userId)
    }
}
