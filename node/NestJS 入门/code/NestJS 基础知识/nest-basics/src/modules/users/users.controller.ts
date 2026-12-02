import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Ip,
  Param,
  Post,
  Put,
  Query,
  Redirect,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { LoggingInterceptor } from '../../common/interceptors/logging.interceptor';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtUser } from '../../common/types/jwt-user.interface';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import type { Response } from 'express';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(RolesGuard)
@UseFilters(HttpExceptionFilter)
@UseInterceptors(LoggingInterceptor)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('legacy')
  @Redirect('/users', 301)
  legacy(): void {}

  // 自定义参数装饰器 @CurrentUser()：从 AuthGuard 写入的 request.user 里取当前用户
  @Get('me')
  me(@CurrentUser() user: JwtUser): JwtUser {
    return user;
  }

  @Get()
  findAll(@Query('page') page = 1, @Query('size') size = 10) {
    return this.usersService.findAll(Number(page), Number(size));
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: number) {
    return this.usersService.findOne(String(id));
  }

  @Get(':id/detail')
  detail(
    @Param('id') id: string,
    @Query('page') page: number,
    @Headers('authorization') auth: string,
    @Ip() ip: string,
  ): object {
    return { id, page, auth, ip };
  }

  @Post()
  @HttpCode(201)
  create(@Body() body: CreateUserDto) {
    return this.usersService.create(body);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: UpdateUserDto) {
    return this.usersService.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string): void {
    this.usersService.remove(id);
  }
}
