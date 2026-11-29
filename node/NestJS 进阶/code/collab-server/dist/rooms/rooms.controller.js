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
exports.RoomsController = void 0
const common_1 = require('@nestjs/common')
const room_service_1 = require('./room.service')
const rate_limit_guard_1 = require('../ratelimit/rate-limit.guard')
let RoomsController = class RoomsController {
    constructor(rooms) {
        this.rooms = rooms
    }
    /** 建房。跨平台限流 Guard：POST 每 IP 10s 最多 5 次（第 5 篇实现） */
    async create(name, ownerId, temp) {
        const meta = await this.rooms.create(name ?? `房间-${Date.now()}`, Number(ownerId ?? 0), temp === '1')
        return meta
    }
    /** 聚合视图：第 4 篇演示 Cache Aside 与写路径失效 */
    async full(id) {
        const full = await this.rooms.getFull(id)
        if (!full) throw new common_1.NotFoundException(`房间 ${id} 不存在`)
        return full
    }
    /** 历史消息：由第 3 篇的队列消费者写入 */
    async messages(id, limit) {
        return this.rooms.readMessages(id, Number(limit ?? 20))
    }
    async list() {
        const ids = await this.rooms.listIds()
        const metas = await Promise.all(ids.map(id => this.rooms.getMeta(id)))
        return metas.filter(Boolean)
    }
}
exports.RoomsController = RoomsController
__decorate(
    [
        (0, common_1.Post)(),
        (0, common_1.UseGuards)(rate_limit_guard_1.RoomCreateRateLimitGuard),
        __param(0, (0, common_1.Query)('name')),
        __param(1, (0, common_1.Query)('ownerId')),
        __param(2, (0, common_1.Query)('temp')),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [String, String, String]),
        __metadata('design:returntype', Promise)
    ],
    RoomsController.prototype,
    'create',
    null
)
__decorate(
    [
        (0, common_1.Get)(':id/full'),
        __param(0, (0, common_1.Param)('id')),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [String]),
        __metadata('design:returntype', Promise)
    ],
    RoomsController.prototype,
    'full',
    null
)
__decorate(
    [
        (0, common_1.Get)(':id/messages'),
        __param(0, (0, common_1.Param)('id')),
        __param(1, (0, common_1.Query)('limit')),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [String, String]),
        __metadata('design:returntype', Promise)
    ],
    RoomsController.prototype,
    'messages',
    null
)
__decorate(
    [
        (0, common_1.Get)(),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    RoomsController.prototype,
    'list',
    null
)
exports.RoomsController = RoomsController = __decorate(
    [(0, common_1.Controller)('rooms'), __metadata('design:paramtypes', [room_service_1.RoomService])],
    RoomsController
)
