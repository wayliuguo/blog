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
Object.defineProperty(exports, '__esModule', { value: true })
exports.RoomsModule = void 0
const common_1 = require('@nestjs/common')
const rooms_controller_1 = require('./rooms.controller')
const room_service_1 = require('./room.service')
const ratelimit_module_1 = require('../ratelimit/ratelimit.module')
/** 房间域：RoomService 是全站都要用的「源数据管家」，所以 exports 出去 */
let RoomsModule = class RoomsModule {}
exports.RoomsModule = RoomsModule
exports.RoomsModule = RoomsModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [ratelimit_module_1.RateLimitModule], // 建房限流 Guard 需要注入 RateLimitService
            controllers: [rooms_controller_1.RoomsController],
            providers: [room_service_1.RoomService],
            exports: [room_service_1.RoomService]
        })
    ],
    RoomsModule
)
