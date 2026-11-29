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
exports.QueueController = void 0
const common_1 = require('@nestjs/common')
const bull_1 = require('@nestjs/bull')
/** 队列健康度：第 3 篇 e2e 用来观察 completed/failed 计数 */
let QueueController = class QueueController {
    constructor(queue) {
        this.queue = queue
    }
    async stats() {
        const counts = await this.queue.getJobCounts()
        return { ...counts }
    }
}
exports.QueueController = QueueController
__decorate(
    [
        (0, common_1.Get)('stats'),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    QueueController.prototype,
    'stats',
    null
)
exports.QueueController = QueueController = __decorate(
    [
        (0, common_1.Controller)('queue'),
        __param(0, (0, bull_1.InjectQueue)('chat-messages')),
        __metadata('design:paramtypes', [Object])
    ],
    QueueController
)
