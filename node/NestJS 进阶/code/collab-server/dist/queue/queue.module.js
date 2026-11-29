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
exports.MessageQueueModule = void 0
const common_1 = require('@nestjs/common')
const bull_1 = require('@nestjs/bull')
const rooms_module_1 = require('../rooms/rooms.module')
const presence_module_1 = require('../ws/presence.module')
const message_queue_service_1 = require('./message-queue.service')
const message_processor_1 = require('./message.processor')
const queue_controller_1 = require('./queue.controller')
/**
 * 队列域：BullModule.forRoot（全局连接配置）已在 AppModule 注册一次，
 * 这里 registerQueue 拿到 'chat-messages' 队列的注入令牌。
 * 消费者（MessageProcessor）需要 RoomService 与 PresenceService 算离线信箱；
 * 网关（WsModule）反过来依赖生产者 —— 方向一致，没有环。
 */
let MessageQueueModule = class MessageQueueModule {}
exports.MessageQueueModule = MessageQueueModule
exports.MessageQueueModule = MessageQueueModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [
                bull_1.BullModule.registerQueue({ name: 'chat-messages' }),
                rooms_module_1.RoomsModule,
                presence_module_1.PresenceModule
            ],
            controllers: [queue_controller_1.QueueController],
            providers: [message_queue_service_1.MessageQueueService, message_processor_1.MessageProcessor],
            exports: [message_queue_service_1.MessageQueueService]
        })
    ],
    MessageQueueModule
)
