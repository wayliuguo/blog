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
Object.defineProperty(exports, '__esModule', { value: true })
exports.NotifyModule =
    exports.NotifyController =
    exports.RoomBroadcastDto =
    exports.BroadcastDto =
    exports.NotificationService =
        void 0
const common_1 = require('@nestjs/common')
const class_validator_1 = require('class-validator')
/**
 * 广播服务：把 Socket.IO 的 server 实例包成普通 Injectable，
 * HTTP 控制器、定时任务（第 2 篇）都能直接注入它发消息，不必直接依赖 Gateway。
 */
let NotificationService = class NotificationService {
    constructor() {
        this.server = null
    }
    /** 由 ChatGateway 的 afterInit() 调用，注入真实 server */
    setServer(server) {
        this.server = server
    }
    /** 全站广播 */
    emitAll(event, data) {
        this.server?.emit(event, data)
    }
    /** 房间广播（含发送者自己） */
    emitRoom(room, event, data) {
        this.server?.to(room).emit(event, data)
    }
}
exports.NotificationService = NotificationService
exports.NotificationService = NotificationService = __decorate([(0, common_1.Injectable)()], NotificationService)
class BroadcastDto {}
exports.BroadcastDto = BroadcastDto
__decorate(
    [(0, class_validator_1.IsString)(), __metadata('design:type', String)],
    BroadcastDto.prototype,
    'event',
    void 0
)
__decorate(
    [(0, class_validator_1.IsObject)(), __metadata('design:type', Object)],
    BroadcastDto.prototype,
    'data',
    void 0
)
class RoomBroadcastDto extends BroadcastDto {}
exports.RoomBroadcastDto = RoomBroadcastDto
__decorate(
    [(0, class_validator_1.IsString)(), __metadata('design:type', String)],
    RoomBroadcastDto.prototype,
    'room',
    void 0
)
__decorate(
    [(0, class_validator_1.IsNumber)(), __metadata('design:type', Number)],
    RoomBroadcastDto.prototype,
    'userId',
    void 0
)
/** HTTP 接口触发 WS 广播：内部系统通知、运营公告都走这里 */
let NotifyController = class NotifyController {
    constructor(notification) {
        this.notification = notification
    }
    broadcast(dto) {
        this.notification.emitAll(dto.event, dto.data)
        return { sent: dto.event, scope: 'all' }
    }
    broadcastRoom(dto) {
        this.notification.emitRoom(`room:${dto.room}`, dto.event, dto.data)
        return { sent: dto.event, scope: `room:${dto.room}` }
    }
}
exports.NotifyController = NotifyController
__decorate(
    [
        (0, common_1.Post)(),
        __param(0, (0, common_1.Body)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [BroadcastDto]),
        __metadata('design:returntype', void 0)
    ],
    NotifyController.prototype,
    'broadcast',
    null
)
__decorate(
    [
        (0, common_1.Post)('room'),
        __param(0, (0, common_1.Body)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [RoomBroadcastDto]),
        __metadata('design:returntype', void 0)
    ],
    NotifyController.prototype,
    'broadcastRoom',
    null
)
exports.NotifyController = NotifyController = __decorate(
    [(0, common_1.Controller)('notify'), __metadata('design:paramtypes', [NotificationService])],
    NotifyController
)
let NotifyModule = class NotifyModule {}
exports.NotifyModule = NotifyModule
exports.NotifyModule = NotifyModule = __decorate(
    [
        (0, common_1.Module)({
            controllers: [NotifyController],
            providers: [NotificationService],
            exports: [NotificationService]
        })
    ],
    NotifyModule
)
