import { Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { Roles } from '../../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { AppointmentService } from './appointment.service'

/** 审批流（行政管理员）：通过 / 驳回。RBAC 由 @Roles + 全局 RolesGuard 完成 */
@ApiTags('审批流')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('approvals')
export class ApprovalController {
    constructor(private readonly service: AppointmentService) {}

    @Get()
    listPending(@AuthUser() user: AuthUserPayload) {
        return this.service.list(user, { status: 'pending' } as any)
    }

    /** 通过审批 → 生成核销二维码的前置条件 */
    @Post(':id/approve')
    approve(@AuthUser() user: AuthUserPayload, @Param('id', ParseIntPipe) id: number) {
        return this.service.review(user, id, 'approve')
    }

    /** 驳回审批 */
    @Post(':id/reject')
    reject(@AuthUser() user: AuthUserPayload, @Param('id', ParseIntPipe) id: number) {
        return this.service.review(user, id, 'reject')
    }
}
