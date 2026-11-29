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
exports.TasksModule = void 0
const common_1 = require('@nestjs/common')
const notify_module_1 = require('../notify/notify.module')
const rooms_module_1 = require('../rooms/rooms.module')
const presence_module_1 = require('../ws/presence.module')
const stats_task_1 = require('./stats.task')
/** 后台任务域：定时统计与房间治理（第 2 篇） */
let TasksModule = class TasksModule {}
exports.TasksModule = TasksModule
exports.TasksModule = TasksModule = __decorate(
    [
        (0, common_1.Module)({
            imports: [notify_module_1.NotifyModule, rooms_module_1.RoomsModule, presence_module_1.PresenceModule],
            controllers: [stats_task_1.StatsController],
            providers: [stats_task_1.StatsTask]
        })
    ],
    TasksModule
)
