import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { Roles } from '../../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { AppointmentService } from './appointment.service'
import { CreateAppointmentDto } from './dto/create-appointment.dto'
import { QueryAppointmentDto } from './dto/query-appointment.dto'

@ApiTags('访客预约')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('appointments')
export class AppointmentController {
    constructor(private readonly service: AppointmentService) {}

    /**
     * 提交预约（员工发起）。防刷：全局 ThrottlerGuard 之外再加接口级限流，
     * 同账号 1 分钟最多 3 次（对照《Redis 操作篇》限流一节的手写版本）。
     */
    @Post()
    @Roles('employee', 'admin')
    @Throttle({ default: { limit: 4, ttl: 60000 } })
    create(@AuthUser() user: AuthUserPayload, @Body() dto: CreateAppointmentDto) {
        return this.service.create(user, dto)
    }

    /** 预约列表：数据权限在 Service 内按角色注入（admin 全部 / employee 本部门 / guard 待核销） */
    @Get()
    list(@AuthUser() user: AuthUserPayload, @Query() query: QueryAppointmentDto) {
        return this.service.list(user, query)
    }

    /** 待核销列表（门卫端，WebSocket 断线时的兜底数据源） */
    @Get('checkin/pending')
    @Roles('guard')
    pendingCheckin(@AuthUser() user: AuthUserPayload) {
        return this.service.pendingCheckin(user)
    }

    @Get(':id')
    detail(@AuthUser() user: AuthUserPayload, @Param('id', ParseIntPipe) id: number) {
        return this.service.detail(user, id)
    }
}
