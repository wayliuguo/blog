import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsInt, IsString, MinLength } from 'class-validator'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { Roles } from '../../common/decorators/roles.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { RolesGuard } from '../auth/guards/roles.guard'
import { CheckinService } from './checkin.service'

export class VerifyDto {
    @IsString()
    @MinLength(8)
    token!: string
}

export class QrcodeDto {
    @IsInt()
    appointmentId!: number
}

@ApiTags('核销')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('checkin')
export class CheckinController {
    constructor(private readonly service: CheckinService) {}

    /** 员工获取临时二维码（仅本人已通过的预约） */
    @Post('qrcode')
    @Roles('employee')
    qrcode(@AuthUser() user: AuthUserPayload, @Body() dto: QrcodeDto) {
        return this.service.qrcode(user, dto.appointmentId)
    }

    /** 门卫扫码核销 */
    @Post('verify')
    @Roles('guard')
    verify(@AuthUser() user: AuthUserPayload, @Body() dto: VerifyDto) {
        return this.service.verify(user, dto.token)
    }

    /** 门卫的核销记录台账 */
    @Get('records')
    @Roles('guard')
    records(@AuthUser() user: AuthUserPayload) {
        return this.service.records(user)
    }
}
