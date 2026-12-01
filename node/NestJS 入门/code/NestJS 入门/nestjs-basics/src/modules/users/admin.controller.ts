import { Controller, Get, UseGuards } from '@nestjs/common'
import { Roles } from '../../common/decorators/roles.decorator'
import { RolesGuard } from '../../common/guards/roles.guard'
import { User } from '../../database/entities/user.entity'
import { UsersService } from './users.service'

@Controller('admin')
@UseGuards(RolesGuard)
export class AdminController {
    constructor(private readonly usersService: UsersService) {}

    @Roles('admin')
    @Get('users')
    findAll(): User[] {
        return this.usersService.findAll()
    }
}
