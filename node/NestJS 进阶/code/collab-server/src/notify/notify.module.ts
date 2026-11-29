import { Body, Controller, Injectable, Module, Post } from '@nestjs/common'
import { Server } from 'socket.io'
import { IsNumber, IsObject, IsString } from 'class-validator'

/**
 * 广播服务：把 Socket.IO 的 server 实例包成普通 Injectable，
 * HTTP 控制器、定时任务（第 2 篇）都能直接注入它发消息，不必直接依赖 Gateway。
 */
@Injectable()
export class NotificationService {
    private server: Server | null = null

    /** 由 ChatGateway 的 afterInit() 调用，注入真实 server */
    setServer(server: Server): void {
        this.server = server
    }

    /** 全站广播 */
    emitAll(event: string, data: unknown): void {
        this.server?.emit(event, data)
    }

    /** 房间广播（含发送者自己） */
    emitRoom(room: string, event: string, data: unknown): void {
        this.server?.to(room).emit(event, data)
    }
}

export class BroadcastDto {
    @IsString()
    event: string

    @IsObject()
    data: Record<string, unknown>
}

export class RoomBroadcastDto extends BroadcastDto {
    @IsString()
    room: string

    @IsNumber()
    userId: number
}

/** HTTP 接口触发 WS 广播：内部系统通知、运营公告都走这里 */
@Controller('notify')
export class NotifyController {
    constructor(private readonly notification: NotificationService) {}

    @Post()
    broadcast(@Body() dto: BroadcastDto) {
        this.notification.emitAll(dto.event, dto.data)
        return { sent: dto.event, scope: 'all' }
    }

    @Post('room')
    broadcastRoom(@Body() dto: RoomBroadcastDto) {
        this.notification.emitRoom(`room:${dto.room}`, dto.event, dto.data)
        return { sent: dto.event, scope: `room:${dto.room}` }
    }
}

@Module({
    controllers: [NotifyController],
    providers: [NotificationService],
    exports: [NotificationService]
})
export class NotifyModule {}
