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
var StatsClientService_1
Object.defineProperty(exports, '__esModule', { value: true })
exports.RemoteModule =
    exports.RemoteStatsController =
    exports.StatsClientService =
    exports.StatsMicroserviceController =
        void 0
const common_1 = require('@nestjs/common')
const microservices_1 = require('@nestjs/microservices')
const rxjs_1 = require('rxjs')
const rooms_module_1 = require('../rooms/rooms.module')
const presence_module_1 = require('../ws/presence.module')
const presence_service_1 = require('../ws/presence.service')
const room_service_1 = require('../rooms/room.service')
/**
 * 第 6 篇：把「统计查询」拆成微服务。
 * 同一进程双通道 —— HTTP(3100) 面向用户，TCP(3201) 面向内部调用方。
 * 生产里只需把 main.ts 的 connectMicroservice 换成独立入口文件
 * （NestFactory.createMicroservice），代码一行不用改；对照参考 microservice-demo。
 */
/** 微服务端：TCP 3201 上监听 room.stats 命令 */
let StatsMicroserviceController = class StatsMicroserviceController {
    constructor(presence, rooms) {
        this.presence = presence
        this.rooms = rooms
    }
    async roomStats(data) {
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
exports.StatsMicroserviceController = StatsMicroserviceController
__decorate(
    [
        (0, microservices_1.MessagePattern)({ cmd: 'room.stats' }),
        __param(0, (0, microservices_1.Payload)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [Object]),
        __metadata('design:returntype', Promise)
    ],
    StatsMicroserviceController.prototype,
    'roomStats',
    null
)
exports.StatsMicroserviceController = StatsMicroserviceController = __decorate(
    [
        (0, common_1.Controller)(),
        __metadata('design:paramtypes', [presence_service_1.PresenceService, room_service_1.RoomService])
    ],
    StatsMicroserviceController
)
/** HTTP 侧客户端：注入 STATS_SERVICE 这个 ClientProxy 转发调用 */
let StatsClientService = (StatsClientService_1 = class StatsClientService {
    constructor(statsClient) {
        this.statsClient = statsClient
        this.logger = new common_1.Logger(StatsClientService_1.name)
    }
    onModuleInit() {
        // 提前建立 TCP 连接，避免第一次请求才开始握手
        this.statsClient.connect()
    }
    async fetchRoomStats(requester) {
        return this.statsClient
            .send({ cmd: 'room.stats' }, { requester })
            .pipe(
                (0, rxjs_1.timeout)(3000), // 微服务不响应时快速失败，而不是无限等
                (0, rxjs_1.catchError)(err => {
                    this.logger.error(`调用统计微服务失败：${err.message}`)
                    return (0, rxjs_1.of)({ via: 'fallback', error: err.message })
                })
            )
            .toPromise()
    }
})
exports.StatsClientService = StatsClientService
exports.StatsClientService =
    StatsClientService =
    StatsClientService_1 =
        __decorate(
            [
                (0, common_1.Injectable)(),
                __param(0, (0, common_1.Inject)('STATS_SERVICE')),
                __metadata('design:paramtypes', [microservices_1.ClientProxy])
            ],
            StatsClientService
        )
let RemoteStatsController = class RemoteStatsController {
    constructor(statsClient) {
        this.statsClient = statsClient
    }
    /** HTTP → ClientProxy → TCP 微服务 → 原路返回 */
    async stats() {
        return this.statsClient.fetchRoomStats('http-gateway')
    }
}
exports.RemoteStatsController = RemoteStatsController
__decorate(
    [
        (0, common_1.Get)('stats'),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    RemoteStatsController.prototype,
    'stats',
    null
)
exports.RemoteStatsController = RemoteStatsController = __decorate(
    [(0, common_1.Controller)('remote'), __metadata('design:paramtypes', [StatsClientService])],
    RemoteStatsController
)
let RemoteModule = class RemoteModule {}
exports.RemoteModule = RemoteModule
exports.RemoteModule = RemoteModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [
                rooms_module_1.RoomsModule,
                presence_module_1.PresenceModule, // PresenceService 从这里来
                microservices_1.ClientsModule.register([
                    {
                        name: 'STATS_SERVICE',
                        transport: microservices_1.Transport.TCP,
                        options: { host: '127.0.0.1', port: 3201 }
                    }
                ])
            ],
            controllers: [StatsMicroserviceController, RemoteStatsController],
            providers: [StatsClientService],
            exports: [StatsClientService]
        })
    ],
    RemoteModule
)
