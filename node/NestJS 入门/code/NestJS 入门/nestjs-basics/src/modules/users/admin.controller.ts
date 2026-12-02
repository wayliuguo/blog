import { Controller, Get, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UsersService } from './users.service';

@Controller('admin')
@UseGuards(RolesGuard)
export class AdminController {
  constructor(private readonly usersService: UsersService) {}

  @Roles('admin')
  @Get('users')
  async findAll(@Res({ passthrough: true }) res: Response) {
    const result = await this.usersService.findAll();
    res.setHeader('X-Cache', result.hit ? 'HIT' : 'MISS');
    return result.list;
  }
}
