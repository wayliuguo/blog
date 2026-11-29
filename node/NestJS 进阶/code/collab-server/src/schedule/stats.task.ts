import { Body, Controller, Delete, Get, Injectable, Logger, Module, Param, Post } from '@nestjs/common'
import { Interval, SchedulerRegistry, Timeout } from '@nestjs/schedule'
import { CronJob } from 'cron'
import { NotificationService } from '../notify/notify.module'
import { PresenceService } from '../ws/presence.service'
import { RoomService } from '../rooms/room.service'
import { RedisService } from '../redis/redis.module'

/**
 * 平台后台任务：定时广播在线统计 + 清理无人临时房间。
 * 生产里把这两个周期改成 Cron 表达式（如每天凌晨 2 点）即可，
 * 演示阶段用秒级周期，方便 e2e 在十几秒内观察到结果。
 */
@Injectable()
export class StatsTask {
    private readonly logger = new Logger(StatsTask.name)

    constructor(
        private readonly notification: NotificationService,
        private readonly presence: PresenceService,
        private readonly rooms: RoomService,
        private readonly redis: RedisService,
        private readonly schedulerRegistry: SchedulerRegistry
    ) {
        // 最新一份统计快照存 Redis，HTTP /stats/snapshot 随时可读，e2e 断言它
        void this.bootstrapSnapshot()
    }

    /** 每 5 秒广播一次在线统计 */
    @Interval(5000)
    async broadcastStats(): Promise<void> {
        const snapshot = await this.buildSnapshot()
        this.notification.emitAll('stats', snapshot)
        await this.redis.raw.set('stats:latest', JSON.stringify(snapshot))
        this.logger.log(`统计广播完成：在线 ${snapshot.onlineCount} 人 / ${snapshot.roomCount} 个房间`)
    }

    /** 每 15 秒扫描一次：删除无人且标记为临时的房间 */
    @Interval(15000)
    async cleanupTempRooms(): Promise<void> {
        const ids = await this.rooms.listIds()
        let removed = 0
        for (const id of ids) {
            if (await this.rooms.removeIfEmptyTemp(id)) removed++
        }
        if (removed > 0) this.logger.warn(`临时房间清理：删除 ${removed} 个（候选 ${ids.length} 个）`)
    }

    /** 延迟 6 秒的一次性任务：演示 @Timeout */
    @Timeout(6000)
    onceAfterStartup(): void {
        this.logger.log('启动 6 秒后的一次性预热任务（@Timeout）')
    }

    /** 动态任务：运行期用 CronJob 现场注册 / 停止，不重启进程 */
    addDynamicJob(name: string, cronTime: string): boolean {
        if (this.schedulerRegistry.doesExist('cron', name)) return false
        const job = new CronJob(cronTime, () => this.logger.log(`动态任务 ${name} 执行`))
        this.schedulerRegistry.addCronJob(name, job)
        job.start()
        return true
    }

    stopDynamicJob(name: string): boolean {
        if (!this.schedulerRegistry.doesExist('cron', name)) return false
        this.schedulerRegistry.deleteCronJob(name) // 停止并从注册表移除，可再次注册
        return true
    }

    private async buildSnapshot() {
        const ids = await this.rooms.listIds()
        return {
            onlineCount: this.presence.onlineCount(),
            onlineUserIds: this.presence.onlineUserIds(),
            roomCount: ids.length,
            ts: Date.now()
        }
    }

    private async bootstrapSnapshot(): Promise<void> {
        if (!(await this.redis.raw.exists('stats:latest'))) {
            await this.redis.raw.set('stats:latest', JSON.stringify(await this.buildSnapshot()))
        }
    }
}

/** HTTP 读侧：定时任务写的快照，e2e 用来断言「任务真的在跑」 */
@Controller('stats')
export class StatsController {
    constructor(
        private readonly redis: RedisService,
        private readonly statsTask: StatsTask
    ) {}

    @Get('snapshot')
    async snapshot() {
        const raw = await this.redis.raw.get('stats:latest')
        return raw ? JSON.parse(raw) : null
    }

    /** 运行期动态注册任务（第 2 篇演示 SchedulerRegistry） */
    @Post('jobs')
    addJob(@Body() dto: { name: string; cron: string }) {
        return { created: this.statsTask.addDynamicJob(dto.name, dto.cron) }
    }

    @Delete('jobs/:name')
    stopJob(@Param('name') name: string) {
        return { stopped: this.statsTask.stopDynamicJob(name) }
    }
}
