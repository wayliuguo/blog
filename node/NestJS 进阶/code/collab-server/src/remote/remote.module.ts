import { Controller, Get, Inject, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common'
import { ClientsModule, ClientProxy, MessagePattern, Payload, Transport } from '@nestjs/microservices'
import { timeout, catchError, of } from 'rxjs'
import { RoomsModule } from '../rooms/rooms.module'
import { PresenceModule } from '../ws/presence.module'
import { PresenceService } from '../ws/presence.service'
import { RoomService } from '../rooms/room.service'

/**
 * 第 6 篇：把「统计查询」拆成微服务。
 * 同一进程双通道 —— HTTP(3100) 面向用户，TCP(3201) 面向内部调用方。
 * 生产里只需把 main.ts 的 connectMicroservice 换成独立入口文件
 * （NestFactory.createMicroservice），代码一行不用改；对照参考 microservice-demo。
 */

/** 微服务端：TCP 3201 上监听 room.stats 命令 */
@Controller()
export class StatsMicroserviceController {
    constructor(
        private readonly presence: PresenceService,
        private readonly rooms: RoomService
    ) {}

    @MessagePattern({ cmd: 'room.stats' })
    async roomStats(@Payload() data: { requester?: string }) {
        const ids = await this.rooms.listIds()
        return {
            via: 'TCP microservice',
            requester: data?.requester ?? null,
            onlineCount: this.presence.onlineCount(),
            onlineUserIds: this.presence.onlineUserIds(),
            roomCount: ids.length,
            ts: Date.now()
        }
    }
}

/** HTTP 侧客户端：注入 STATS_SERVICE 这个 ClientProxy 转发调用 */
@Injectable()
export class StatsClientService implements OnModuleInit {
    private readonly logger = new Logger(StatsClientService.name)
    constructor(@Inject('STATS_SERVICE') private readonly statsClient: ClientProxy) {}

    onModuleInit(): void {
        // 提前建立 TCP 连接，避免第一次请求才开始握手
        this.statsClient.connect()
    }

    async fetchRoomStats(requester: string) {
        return this.statsClient
            .send({ cmd: 'room.stats' }, { requester })
            .pipe(
                timeout(3000), // 微服务不响应时快速失败，而不是无限等
                catchError(err => {
                    this.logger.error(`调用统计微服务失败：${err.message}`)
                    return of({ via: 'fallback', error: err.message })
                })
            )
            .toPromise()
    }
}

@Controller('remote')
export class RemoteStatsController {
    constructor(private readonly statsClient: StatsClientService) {}

    /** HTTP → ClientProxy → TCP 微服务 → 原路返回 */
    @Get('stats')
    async stats() {
        return this.statsClient.fetchRoomStats('http-gateway')
    }
}

@Module({
    imports: [
        RoomsModule,
        PresenceModule, // PresenceService 从这里来
        ClientsModule.register([
            {
                name: 'STATS_SERVICE',
                transport: Transport.TCP,
                options: { host: '127.0.0.1', port: 3201 }
            }
        ])
    ],
    controllers: [StatsMicroserviceController, RemoteStatsController],
    providers: [StatsClientService],
    exports: [StatsClientService]
})
export class RemoteModule {}
