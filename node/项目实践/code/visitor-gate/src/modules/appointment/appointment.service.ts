import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, Repository } from 'typeorm'
import { InjectQueue } from '@nestjs/bull'
import { Queue } from 'bull'
import { Visitor } from '../visitor/visitor.entity'
import { Appointment, APPOINTMENT_STATUS, AppointmentStatus } from './appointment.entity'
import { CreateAppointmentDto } from './dto/create-appointment.dto'
import { QueryAppointmentDto } from './dto/query-appointment.dto'
import { AuthUserPayload } from '../../common/decorators/auth-user.decorator'

@Injectable()
export class AppointmentService {
    constructor(
        @InjectRepository(Appointment)
        private readonly appointmentRepo: Repository<Appointment>,
        @InjectRepository(Visitor)
        private readonly visitorRepo: Repository<Visitor>,
        private readonly dataSource: DataSource,
        private readonly events: EventEmitter2,
        @InjectQueue('gate-tasks') private readonly tasksQueue: Queue
    ) {}

    /**
     * 提交预约（员工）。事务内：建档或复用访客 → 插预约 → 发事件。
     * MQ/WS 都不在这里同步等待：审批结果通知走队列，实时刷新走事件。
     */
    async create(user: AuthUserPayload, dto: CreateAppointmentDto) {
        const visitStart = new Date(dto.visitStart)
        const visitEnd = new Date(dto.visitEnd)
        if (visitStart >= visitEnd) throw new BadRequestException('到访时段无效：开始时间必须早于结束时间')

        return this.dataSource.transaction(async manager => {
            // 访客复用：手机号已建档直接用，否则建档
            let visitorId: number
            if (dto.visitorId) {
                visitorId = dto.visitorId
            } else {
                if (!dto.visitorName || !dto.visitorPhone) {
                    throw new BadRequestException('新访客必须提供姓名与手机号')
                }
                const existing = await this.visitorRepo.findOneBy({ phone: dto.visitorPhone })
                if (existing) {
                    visitorId = existing.id
                } else {
                    const inserted = await manager.insert(Visitor, {
                        name: dto.visitorName,
                        phone: dto.visitorPhone,
                        idNumber: null
                    })
                    visitorId = (inserted.generatedMaps[0] as Visitor).id
                }
            }

            const saved = await manager
                .insert(Appointment, {
                    visitorId,
                    hostId: user.sub,
                    departmentId: user.departmentId!,
                    purpose: dto.purpose,
                    visitStart,
                    visitEnd,
                    status: APPOINTMENT_STATUS.PENDING
                })
                .then(r => r.generatedMaps[0] as Appointment)

            const appointment = await manager.findOneByOrFail(Appointment, { id: saved.id })
            // 进程内事件：行政端实时刷新待审批列表（ws 网关订阅）
            this.events.emit('appointment.submitted', {
                appointmentId: appointment.id,
                departmentId: appointment.departmentId
            })
            return appointment
        })
    }

    /** 证件号脱敏：保留前 6 后 4 */
    private maskIdNumber(raw?: string): string | null {
        if (!raw || raw.length < 10) return null
        return raw.slice(0, 6) + '****' + raw.slice(-4)
    }

    /**
     * 预约列表 + RBAC 数据权限：
     * - admin：全部部门
     * - employee：只看本部门
     * - guard：只看待核销（approved）
     */
    async list(user: AuthUserPayload, query: QueryAppointmentDto) {
        const { page = 1, pageSize = 10, status, visitStartFrom, visitStartTo } = query
        const qb = this.appointmentRepo
            .createQueryBuilder('a')
            .leftJoinAndSelect('a.visitor', 'v')
            .leftJoinAndSelect('a.host', 'h')

        if (user.role === 'employee') {
            qb.andWhere('a.departmentId = :dept', { dept: user.departmentId })
        } else if (user.role === 'guard') {
            qb.andWhere('a.status = :st', { st: APPOINTMENT_STATUS.APPROVED })
        }
        if (status) qb.andWhere('a.status = :status', { status })
        if (visitStartFrom) qb.andWhere('a.visitStart >= :from', { from: visitStartFrom })
        if (visitStartTo) qb.andWhere('a.visitStart <= :to', { to: visitStartTo })

        qb.orderBy('a.id', 'DESC')
            .skip((page - 1) * pageSize)
            .take(pageSize)
        const [items, total] = await qb.getManyAndCount()
        return { items, total, page, pageSize }
    }

    async detail(user: AuthUserPayload, id: number) {
        const appointment = await this.appointmentRepo.findOne({
            where: { id },
            relations: ['visitor', 'host']
        })
        if (!appointment) throw new NotFoundException('预约不存在')
        this.assertVisible(user, appointment)
        return appointment
    }

    /** 数据权限校验：员工只能看本部门预约，否则 403 */
    private assertVisible(user: AuthUserPayload, appointment: Appointment) {
        if (user.role === 'employee' && appointment.departmentId !== user.departmentId) {
            throw new ForbiddenException('只能查看本部门的预约')
        }
    }

    /**
     * 审批（通过/驳回，admin）。防并发审批：条件更新 WHERE status = 'pending'，
     * affected = 0 说明已被处理或状态不对（对照进阶篇乐观锁条件更新）。
     */
    async review(user: AuthUserPayload, id: number, action: 'approve' | 'reject') {
        const target = action === 'approve' ? APPOINTMENT_STATUS.APPROVED : APPOINTMENT_STATUS.REJECTED
        const result = await this.appointmentRepo
            .createQueryBuilder()
            .update(Appointment)
            .set({
                status: target,
                approvedBy: user.sub,
                approvedAt: new Date()
            })
            .where('id = :id AND status = :pending', { id, pending: APPOINTMENT_STATUS.PENDING })
            .execute()

        if (!result.affected) {
            const current = await this.appointmentRepo.findOneBy({ id })
            if (!current) throw new NotFoundException('预约不存在')
            throw new BadRequestException(`审批失败：当前状态为 ${current.status}，仅 pending 可审批`)
        }

        const appointment = await this.appointmentRepo.findOneByOrFail({ id })
        // MQ：审批结果异步通知（接待员工 + 访客短信）——不阻塞审批接口
        await this.tasksQueue.add(
            'notify-approval',
            {
                appointmentId: appointment.id,
                action,
                hostId: appointment.hostId,
                visitorName: '访客'
            },
            { attempts: 3, backoff: { type: 'exponential', delay: 1000 } }
        )
        // 进程内事件：推送审批结果给在线员工（ws 网关订阅）
        this.events.emit('appointment.reviewed', {
            appointmentId: appointment.id,
            action,
            hostId: appointment.hostId,
            departmentId: appointment.departmentId
        })
        return appointment
    }

    /** 待核销列表（门卫端）：本部门当天 approved 预约 */
    async pendingCheckin(user: AuthUserPayload) {
        const now = new Date()
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        return this.appointmentRepo
            .createQueryBuilder('a')
            .leftJoinAndSelect('a.visitor', 'v')
            .leftJoinAndSelect('a.host', 'h')
            .where('a.status = :st', { st: APPOINTMENT_STATUS.APPROVED })
            .andWhere('a.visitStart >= :today', { today: todayStart })
            .orderBy('a.visitStart', 'ASC')
            .getMany()
    }
}
