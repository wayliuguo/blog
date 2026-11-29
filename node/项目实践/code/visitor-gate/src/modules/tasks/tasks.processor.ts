import { Logger } from '@nestjs/common'
import { Inject, Injectable } from '@nestjs/common'
import { ClientProxy } from '@nestjs/microservices'
import { InjectQueue, Processor, Process } from '@nestjs/bull'
import { Job, Queue } from 'bull'
import { firstValueFrom, timeout } from 'rxjs'

/**
 * Bull 消费者：gate-tasks 队列的 job 分流处理。
 * 所有「异步但不急」的事都在这里做：调通知微服务（TCP）发短信/站内信。
 * 失败重试策略由投递方指定（attempts: 3 + 指数退避）。
 */
@Processor('gate-tasks')
@Injectable()
export class TasksProcessor {
    private readonly logger = new Logger(TasksProcessor.name)

    constructor(
        @Inject('NOTIFY_SERVICE') private readonly notifyClient: ClientProxy,
        @InjectQueue('gate-tasks') private readonly tasksQueue: Queue
    ) {}

    /** 审批结果通知：走 TCP 微服务 */
    @Process('notify-approval')
    async onNotifyApproval(job: Job<{ appointmentId: number; action: string; hostId: number }>) {
        this.logger.log(`审批结果通知: 预约${job.data.appointmentId} ${job.data.action}`)
        await firstValueFrom(
            this.notifyClient
                .send('notify.send', {
                    type: 'approval_result',
                    userId: job.data.hostId,
                    appointmentId: job.data.appointmentId,
                    content: `您的预约 ${job.data.appointmentId} 已${job.data.action === 'approve' ? '通过' : '被驳回'}`
                })
                .pipe(timeout(5000))
        )
    }

    /** 核销通知：接待员工收到「访客已到场」 */
    @Process('notify-checkin')
    async onNotifyCheckin(job: Job<{ appointmentId: number; hostId: number }>) {
        this.logger.log(`核销通知: 预约${job.data.appointmentId} 已核销`)
        await firstValueFrom(
            this.notifyClient
                .send('notify.send', {
                    type: 'visitor_arrived',
                    userId: job.data.hostId,
                    appointmentId: job.data.appointmentId,
                    content: `预约 ${job.data.appointmentId} 的访客已到场签到`
                })
                .pipe(timeout(5000))
        )
    }

    /** 到访提醒（定时任务投递，延迟发送） */
    @Process('notify-reminder')
    async onNotifyReminder(job: Job<{ appointmentId: number; hostId: number; visitStart: string }>) {
        this.logger.log(`到访提醒: 预约${job.data.appointmentId}`)
        await firstValueFrom(
            this.notifyClient
                .send('notify.send', {
                    type: 'visit_reminder',
                    userId: job.data.hostId,
                    appointmentId: job.data.appointmentId,
                    content: `预约 ${job.data.appointmentId} 将于 ${job.data.visitStart} 开始，请做好接待准备`
                })
                .pipe(timeout(5000))
        )
    }
}
