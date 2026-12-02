import { Controller, Get } from '@nestjs/common';
import { Auth } from '../../common/decorators/auth.decorator';
import { UsersService } from './users.service';

@Controller('admin')
export class AdminController {
  constructor(private readonly usersService: UsersService) {}

  // 组合装饰器 @Auth('admin') = @UseGuards(AuthGuard, RolesGuard) + @Roles('admin')
  @Auth('admin')
  @Get('users')
  findAll() {
    return this.usersService.findAll().list;
  }
}
