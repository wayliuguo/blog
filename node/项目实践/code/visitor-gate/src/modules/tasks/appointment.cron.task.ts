import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Interval, SchedulerRegistry } from '@nestjs/schedule'
import { CronJob } from 'cron'
import { InjectQueue } from '@nestjs/bull'
import { Queue } from 'bull'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { Repository } from 'typeorm'
import { Appointment, APPOINTMENT_STATUS } from '../appointment/appointment.entity'

/**
 * 定时任务三件套（@nestjs/schedule）：
 * 1. expireAppointments：每 10 秒扫描，到访结束时间已过的 pending/approved 置为 expired
 * 2. remindUpcoming：每 10 秒扫描，30 分钟内开始的 approved 预约发提醒（幂等：reminded_at 标记）
 * 3. archiveExpired：手动触发的动态 CronJob，把 30 天前的 expired 归档（教学：动态注册任务）
 * （间隔故意设短便于 e2e 实测，真实项目用分钟/天级表达式）
 */
@Injectable()
export class AppointmentCronTask implements OnModuleInit {
    private readonly logger = new Logger(AppointmentCronTask.name)

    constructor(
        @InjectRepository(Appointment)
        private readonly appointmentRepo: Repository<Appointment>,
        private readonly scheduler: SchedulerRegistry,
        private readonly events: EventEmitter2,
        @InjectQueue('gate-tasks') private readonly tasksQueue: Queue
    ) {}

    onModuleInit() {
        // 动态注册归档任务：默认不自启（每天零点），由管理端按需触发（见 runArchiveNow）
        const job = new CronJob('0 0 * * *', () => {
            void this.archiveExpired()
        })
        this.scheduler.addCronJob('archive-expired', job as any)
        job.stop() // 教学演示：注册后暂停，用 startCronJob 手动开
        this.logger.log('动态归档任务已注册（未启动）')
    }

    /** 到期失效：每 10 秒（@Interval 由 ScheduleModule 驱动） */
    @Interval(10_000)
    async expireAppointments() {
        const now = new Date()
        // 先找出本批要失效的预约（逐条给 ws 推送用），再条件更新一次性置态
        const stale = await this.appointmentRepo
            .createQueryBuilder('a')
            .where('a.status IN (:...st) AND a.visitEnd < :now', {
                st: [APPOINTMENT_STATUS.PENDING, APPOINTMENT_STATUS.APPROVED],
                now
            })
            .getMany()
        if (!stale.length) return

        const result = await this.appointmentRepo
            .createQueryBuilder()
            .update(Appointment)
            .set({ status: APPOINTMENT_STATUS.EXPIRED })
            .where('status IN (:...st) AND visitEnd < :now', {
                st: [APPOINTMENT_STATUS.PENDING, APPOINTMENT_STATUS.APPROVED],
                now
            })
            .execute()
        if (result.affected) {
            this.logger.log(`到期失效: ${result.affected} 条预约置为 expired`)
            for (const a of stale) {
                this.events.emit('appointment.expired', { appointmentId: a.id, hostId: a.hostId })
            }
        }
    }

    /** 到访提醒：每 10 秒，30 分钟内开始的 approved 预约，reminded_at 幂等 */
    @Interval(10_000)
    async remindUpcoming() {
        const now = new Date()
        const in30min = new Date(now.getTime() + 30 * 60 * 1000)
        const upcoming = await this.appointmentRepo
            .createQueryBuilder('a')
            .where('a.status = :st', { st: APPOINTMENT_STATUS.APPROVED })
            .andWhere('a.visitStart BETWEEN :now AND :soon', { now, soon: in30min })
            .andWhere('a.remindedAt IS NULL')
            .getMany()

        for (const a of upcoming) {
            await this.tasksQueue.add(
                'notify-reminder',
                { appointmentId: a.id, hostId: a.hostId, visitStart: a.visitStart.toISOString() },
                { attempts: 3, backoff: { type: 'exponential', delay: 1000 } }
            )
            // 幂等标记：队列失败重试时不再重复提醒
            await this.appointmentRepo.update(a.id, { remindedAt: new Date() })
            this.logger.log(`已投递到访提醒: 预约${a.id}`)
        }
    }

    /** 手动触发一次性归档（管理端按钮 / e2e 验证）：动态 CronJob 一次性启动后即删 */
    async runArchiveNow() {
        const job = new CronJob(new Date(Date.now() + 1000), () => {
            void this.archiveExpired()
        })
        this.scheduler.addCronJob(`archive-now-${Date.now()}`, job as any)
        job.start()
        return { scheduled: true, runAt: new Date(Date.now() + 1000).toISOString() }
    }

    /** 归档：30 天前的 expired → archived */
    private async archiveExpired() {
        const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000)
        const result = await this.appointmentRepo
            .createQueryBuilder()
            .update(Appointment)
            .set({ status: APPOINTMENT_STATUS.ARCHIVED })
            .where('status = :st AND visitEnd < :cutoff', { st: APPOINTMENT_STATUS.EXPIRED, cutoff })
            .execute()
        this.logger.log(`归档完成: ${result.affected} 条`)
        return result.affected ?? 0
    }
}
