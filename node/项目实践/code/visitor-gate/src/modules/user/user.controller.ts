import { Controller, Get, Put, Body, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { User } from './user.entity'

class UpdateProfileDto {
    @IsOptional()
    @IsString()
    @MaxLength(64)
    realName?: string
}

@ApiTags('用户')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('user')
export class UserController {
    constructor(
        @InjectRepository(User)
        private readonly userRepo: Repository<User>
    ) {}

    /** 当前登录用户信息（数据权限上下文：role + departmentId） */
    @Get('profile')
    async profile(@AuthUser() user: AuthUserPayload) {
        const full = await this.userRepo.findOne({
            where: { id: user.sub },
            relations: ['department']
        })
        return {
            id: full?.id,
            username: full?.username,
            realName: full?.realName,
            role: full?.role,
            departmentId: full?.departmentId,
            departmentName: full?.department?.name ?? null
        }
    }

    @Put('profile')
    async updateProfile(@AuthUser() user: AuthUserPayload, @Body() dto: UpdateProfileDto) {
        if (dto.realName) {
            await this.userRepo.update(user.sub, { realName: dto.realName })
        }
        return this.profile(user)
    }
}
