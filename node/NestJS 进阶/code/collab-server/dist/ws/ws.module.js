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
exports.WsModule = void 0
const common_1 = require('@nestjs/common')
const rooms_module_1 = require('../rooms/rooms.module')
const ratelimit_module_1 = require('../ratelimit/ratelimit.module')
const auth_module_1 = require('../auth/auth.module')
const notify_module_1 = require('../notify/notify.module')
const queue_module_1 = require('../queue/queue.module')
const presence_module_1 = require('./presence.module')
const ws_gateway_1 = require('./ws.gateway')
let WsModule = class WsModule {}
exports.WsModule = WsModule
exports.WsModule = WsModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [
                presence_module_1.PresenceModule,
                auth_module_1.AuthModule,
                notify_module_1.NotifyModule,
                rooms_module_1.RoomsModule,
                ratelimit_module_1.RateLimitModule,
                queue_module_1.MessageQueueModule
            ],
            providers: [ws_gateway_1.ChatGateway]
        })
    ],
    WsModule
)
