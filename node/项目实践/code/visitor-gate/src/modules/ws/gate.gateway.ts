import { Logger } from '@nestjs/common'
import {
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
    WebSocketGateway,
    WebSocketServer
} from '@nestjs/websockets'
import { JwtService } from '@nestjs/jwt'
import { OnEvent } from '@nestjs/event-emitter'
import { Server, Socket } from 'socket.io'

/**
 * 门禁实时推送网关（socket.io）：
 * - 握手时验 JWT，按身份进房间：user:{id}（员工/行政收审批结果）、guards（门卫收核销刷新）
 * - service 层通过 EventEmitter2 发事件，网关订阅后按房间推送
 * - 事件注册顺序是 socket.io e2e 的第一坑：先注册监听，再触发服务端动作
 */
@WebSocketGateway({ namespace: '/ws', cors: { origin: true } })
export class GateGateway implements OnGatewayConnection, OnGatewayDisconnect {
    private readonly logger = new Logger(GateGateway.name)
    private online = 0

    @WebSocketServer()
    server!: Server

    constructor(private readonly jwt: JwtService) {}

    handleConnection(client: Socket) {
        // 握手鉴权：优先 auth.token，兼容 ?token= 查询串
        const token = (client.handshake.auth?.token ?? client.handshake.query?.token) as string
        try {
            const payload = this.jwt.verify(token)
            client.data.user = payload
            client.join(`user:${payload.sub}`)
            if (payload.role === 'guard') client.join('guards')
            if (payload.role === 'admin') client.join('admins')
            this.online++
            this.logger.log(`WS 连接: user=${payload.sub} role=${payload.role} 在线=${this.online}`)
        } catch {
            client.emit('error', 'unauthorized')
            client.disconnect(true)
        }
    }

    handleDisconnect(client: Socket) {
        this.online = Math.max(0, this.online - 1)
        this.logger.log(`WS 断开: 在线=${this.online}`)
    }

    /** 员工订阅预约状态变化 */
    @SubscribeMessage('subscribe-appointment')
    onSubscribe(client: Socket, data: { appointmentId: number }) {
        client.join(`appointment:${data.appointmentId}`)
        return { subscribed: data.appointmentId }
    }

    // ---------- service 层发来的进程内事件 → 按房间推送 ----------

    /** 员工提交预约 → 行政管理员端实时刷新待审批列表 */
    @OnEvent('appointment.submitted')
    onSubmitted(payload: { appointmentId: number; departmentId: number }) {
        this.server.to('admins').emit('appointment:new', payload)
    }

    /** 审批结果 → 接待员工 + 该预约的订阅者 */
    @OnEvent('appointment.reviewed')
    onReviewed(payload: { appointmentId: number; action: string; hostId: number; departmentId: number }) {
        this.server
            .to(`user:${payload.hostId}`)
            .to(`appointment:${payload.appointmentId}`)
            .emit('approval:result', payload)
    }

    /** 核销完成 → 门卫房间刷新待核销列表 + 员工房间通知 */
    @OnEvent('checkin.done')
    onCheckin(payload: { appointmentId: number; appointment: any }) {
        this.server.to('guards').emit('checkin:refresh', {
            appointmentId: payload.appointmentId,
            status: payload.appointment.status
        })
        this.server
            .to(`user:${payload.appointment.hostId}`)
            .emit('visitor:arrived', { appointmentId: payload.appointmentId })
    }

    /** 定时任务把预约置为失效 → 各端刷新 */
    @OnEvent('appointment.expired')
    onExpired(payload: { appointmentId: number; hostId: number }) {
        this.server.to(`user:${payload.hostId}`).to('guards').emit('appointment:expired', payload)
    }
}
