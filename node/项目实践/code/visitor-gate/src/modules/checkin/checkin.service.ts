import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import * as QRCode from 'qrcode'
import { RedisService } from '../../shared/redis/redis.module'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, Repository } from 'typeorm'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectQueue } from '@nestjs/bull'
import { Queue } from 'bull'
import { Appointment, APPOINTMENT_STATUS } from '../appointment/appointment.entity'
import { CheckinRecord } from './checkin-record.entity'
import { AuthUserPayload } from '../../common/decorators/auth-user.decorator'

const QR_TOKEN_PREFIX = 'gate:qrcode:'

@Injectable()
export class CheckinService {
    constructor(
        private readonly redis: RedisService,
        @InjectRepository(Appointment)
        private readonly appointmentRepo: Repository<Appointment>,
        @InjectRepository(CheckinRecord)
        private readonly recordRepo: Repository<CheckinRecord>,
        private readonly dataSource: DataSource,
        private readonly events: EventEmitter2,
        @InjectQueue('gate-tasks') private readonly tasksQueue: Queue
    ) {}

    /**
     * 员工获取临时二维码。
     * token 一次性 + 有效期=到访结束时间，存 Redis（GETDEL 保证只能用一次）。
     */
    async qrcode(user: AuthUserPayload, appointmentId: number) {
        const appointment = await this.appointmentRepo.findOneBy({ id: appointmentId })
        if (!appointment) throw new NotFoundException('预约不存在')
        if (appointment.hostId !== user.sub) throw new ForbiddenException('仅本人可获取二维码')
        if (appointment.status !== APPOINTMENT_STATUS.APPROVED) {
            throw new ForbiddenException(`仅已通过的预约可获取二维码，当前状态 ${appointment.status}`)
        }
        const ttl = Math.max(1, Math.floor((appointment.visitEnd.getTime() - Date.now()) / 1000))
        const token = Math.random().toString(36).slice(2) + Date.now().toString(36)
        await this.redis.setex(QR_TOKEN_PREFIX + token, ttl, String(appointment.id))
        // 二维码内容就是 token 本身，门卫扫码后提交 token 到核销接口
        const dataUrl = await QRCode.toDataURL(token, { width: 240 })
        return { appointmentId, token, ttlSeconds: ttl, qrcodeDataUrl: dataUrl }
    }

    /**
     * 门卫扫码核销。
     * 全程在一个事务里：GETDEL token（一次性）→ 校验预约状态 → 条件更新 → 落核销记录。
     */
    async verify(user: AuthUserPayload, token: string) {
        // GETDEL：读取即删除，同一个 token 第二次必失败（Redis 6.2+）
        const rawAppointmentId = await this.redis.getdel(QR_TOKEN_PREFIX + token)
        if (!rawAppointmentId) throw new NotFoundException('二维码无效或已使用')

        const appointmentId = Number(rawAppointmentId)
        return this.dataSource.transaction(async manager => {
            const appointment = await manager.findOneBy(Appointment, { id: appointmentId })
            if (!appointment) throw new NotFoundException('预约不存在')

            // 条件更新：只有 approved 才能核销（并发核销/过期后核销都进不来）
            const result = await manager
                .createQueryBuilder()
                .update(Appointment)
                .set({ status: APPOINTMENT_STATUS.CHECKED_IN, checkedInAt: new Date() })
                .where('id = :id AND status = :approved', {
                    id: appointmentId,
                    approved: APPOINTMENT_STATUS.APPROVED
                })
                .execute()

            if (!result.affected) {
                throw new ForbiddenException(`核销失败：预约状态为 ${appointment.status}，仅 approved 可核销`)
            }

            // 落核销记录（uq_appointment 唯一约束再兜一层底）
            await manager.insert(CheckinRecord, {
                appointmentId,
                guardId: user.sub,
                method: 'qrcode',
                checkedAt: new Date()
            })

            // MQ：异步生成核销通知（接待员工知道访客已到）
            await this.tasksQueue.add(
                'notify-checkin',
                { appointmentId, hostId: appointment.hostId, guardId: user.sub },
                { attempts: 3, backoff: { type: 'exponential', delay: 1000 } }
            )
            // 进程内事件：门卫端实时刷新待核销列表
            this.events.emit('checkin.done', {
                appointmentId,
                departmentId: appointment.departmentId,
                appointment: { ...appointment, status: APPOINTMENT_STATUS.CHECKED_IN }
            })
            return { appointmentId, checkedInAt: new Date() }
        })
    }

    /** 核销记录列表（门卫查询自己的核销台账） */
    async records(user: AuthUserPayload) {
        return this.recordRepo.find({
            where: { guardId: user.sub },
            order: { id: 'DESC' },
            take: 50
        })
    }
}
