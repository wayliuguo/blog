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
  Res,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { LoggingInterceptor } from '../../common/interceptors/logging.interceptor';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { RolesGuard } from '../../common/guards/roles.guard';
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

  @Get()
  async findAll(
    @Query('page') page = 1,
    @Query('size') size = 10,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.usersService.findAll(Number(page), Number(size));
    res.setHeader('X-Cache', result.hit ? 'HIT' : 'MISS');
    return { list: result.list, total: result.total };
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIdPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.usersService.findOne(String(id));
    res.setHeader('X-Cache', result.hit ? 'HIT' : 'MISS');
    return result.data;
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
  remove(@Param('id') id: string): Promise<void> {
    return this.usersService.remove(id);
  }
}
