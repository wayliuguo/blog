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
var StatsTask_1
Object.defineProperty(exports, '__esModule', { value: true })
exports.StatsController = exports.StatsTask = void 0
const common_1 = require('@nestjs/common')
const schedule_1 = require('@nestjs/schedule')
const cron_1 = require('cron')
const notify_module_1 = require('../notify/notify.module')
const presence_service_1 = require('../ws/presence.service')
const room_service_1 = require('../rooms/room.service')
const redis_module_1 = require('../redis/redis.module')
/**
 * 平台后台任务：定时广播在线统计 + 清理无人临时房间。
 * 生产里把这两个周期改成 Cron 表达式（如每天凌晨 2 点）即可，
 * 演示阶段用秒级周期，方便 e2e 在十几秒内观察到结果。
 */
let StatsTask = (StatsTask_1 = class StatsTask {
    constructor(notification, presence, rooms, redis, schedulerRegistry) {
        this.notification = notification
        this.presence = presence
        this.rooms = rooms
        this.redis = redis
        this.schedulerRegistry = schedulerRegistry
        this.logger = new common_1.Logger(StatsTask_1.name)
        // 最新一份统计快照存 Redis，HTTP /stats/snapshot 随时可读，e2e 断言它
        void this.bootstrapSnapshot()
    }
    /** 每 5 秒广播一次在线统计 */
    async broadcastStats() {
        const snapshot = await this.buildSnapshot()
        this.notification.emitAll('stats', snapshot)
        await this.redis.raw.set('stats:latest', JSON.stringify(snapshot))
        this.logger.log(`统计广播完成：在线 ${snapshot.onlineCount} 人 / ${snapshot.roomCount} 个房间`)
    }
    /** 每 15 秒扫描一次：删除无人且标记为临时的房间 */
    async cleanupTempRooms() {
        const ids = await this.rooms.listIds()
        let removed = 0
        for (const id of ids) {
            if (await this.rooms.removeIfEmptyTemp(id)) removed++
        }
        if (removed > 0) this.logger.warn(`临时房间清理：删除 ${removed} 个（候选 ${ids.length} 个）`)
    }
    /** 延迟 6 秒的一次性任务：演示 @Timeout */
    onceAfterStartup() {
        this.logger.log('启动 6 秒后的一次性预热任务（@Timeout）')
    }
    /** 动态任务：运行期用 CronJob 现场注册 / 停止，不重启进程 */
    addDynamicJob(name, cronTime) {
        if (this.schedulerRegistry.doesExist('cron', name)) return false
        const job = new cron_1.CronJob(cronTime, () => this.logger.log(`动态任务 ${name} 执行`))
        this.schedulerRegistry.addCronJob(name, job)
        job.start()
        return true
    }
    stopDynamicJob(name) {
        if (!this.schedulerRegistry.doesExist('cron', name)) return false
        this.schedulerRegistry.deleteCronJob(name) // 停止并从注册表移除，可再次注册
        return true
    }
    async buildSnapshot() {
        const ids = await this.rooms.listIds()
        return {
            onlineCount: this.presence.onlineCount(),
            onlineUserIds: this.presence.onlineUserIds(),
            roomCount: ids.length,
            ts: Date.now()
        }
    }
    async bootstrapSnapshot() {
        if (!(await this.redis.raw.exists('stats:latest'))) {
            await this.redis.raw.set('stats:latest', JSON.stringify(await this.buildSnapshot()))
        }
    }
})
exports.StatsTask = StatsTask
__decorate(
    [
        (0, schedule_1.Interval)(5000),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    StatsTask.prototype,
    'broadcastStats',
    null
)
__decorate(
    [
        (0, schedule_1.Interval)(15000),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    StatsTask.prototype,
    'cleanupTempRooms',
    null
)
__decorate(
    [
        (0, schedule_1.Timeout)(6000),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', void 0)
    ],
    StatsTask.prototype,
    'onceAfterStartup',
    null
)
exports.StatsTask =
    StatsTask =
    StatsTask_1 =
        __decorate(
            [
                (0, common_1.Injectable)(),
                __metadata('design:paramtypes', [
                    notify_module_1.NotificationService,
                    presence_service_1.PresenceService,
                    room_service_1.RoomService,
                    redis_module_1.RedisService,
                    schedule_1.SchedulerRegistry
                ])
            ],
            StatsTask
        )
/** HTTP 读侧：定时任务写的快照，e2e 用来断言「任务真的在跑」 */
let StatsController = class StatsController {
    constructor(redis, statsTask) {
        this.redis = redis
        this.statsTask = statsTask
    }
    async snapshot() {
        const raw = await this.redis.raw.get('stats:latest')
        return raw ? JSON.parse(raw) : null
    }
    /** 运行期动态注册任务（第 2 篇演示 SchedulerRegistry） */
    addJob(dto) {
        return { created: this.statsTask.addDynamicJob(dto.name, dto.cron) }
    }
    stopJob(name) {
        return { stopped: this.statsTask.stopDynamicJob(name) }
    }
}
exports.StatsController = StatsController
__decorate(
    [
        (0, common_1.Get)('snapshot'),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', []),
        __metadata('design:returntype', Promise)
    ],
    StatsController.prototype,
    'snapshot',
    null
)
__decorate(
    [
        (0, common_1.Post)('jobs'),
        __param(0, (0, common_1.Body)()),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [Object]),
        __metadata('design:returntype', void 0)
    ],
    StatsController.prototype,
    'addJob',
    null
)
__decorate(
    [
        (0, common_1.Delete)('jobs/:name'),
        __param(0, (0, common_1.Param)('name')),
        __metadata('design:type', Function),
        __metadata('design:paramtypes', [String]),
        __metadata('design:returntype', void 0)
    ],
    StatsController.prototype,
    'stopJob',
    null
)
exports.StatsController = StatsController = __decorate(
    [(0, common_1.Controller)('stats'), __metadata('design:paramtypes', [redis_module_1.RedisService, StatsTask])],
    StatsController
)
