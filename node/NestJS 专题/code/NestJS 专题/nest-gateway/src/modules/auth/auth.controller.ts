import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString } from 'class-validator';
import { AuthService } from './auth.service';
import { AuthUser } from './auth.types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

export class LoginDto {
  @IsString({ message: '用户名必须是字符串' })
  userName: string;

  @IsString({ message: '密码必须是字符串' })
  password: string;

  @IsString({ message: '设备标识必须是字符串' })
  deviceId: string;
}

export class RefreshDto {
  @IsString()
  refreshToken: string;
}

export class LogoutDto {
  @IsString()
  userId: string;

  @IsString()
  deviceId: string;
}

export class SessionsQuery {
  @IsString()
  userId: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.userName, dto.password, dto.deviceId);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Body() dto: LogoutDto) {
    return this.authService.logout(dto.userId, dto.deviceId);
  }

  @Get('sessions')
  sessions(@Query() query: SessionsQuery) {
    return this.authService.sessions(query.userId);
  }

  @Get('me')
  me(@Headers('authorization') authorization?: string) {
    return this.authService.verifyAccess(authorization);
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  adminOnly(@Req() request: { user: AuthUser }) {
    return { message: '仅管理员可见', user: request.user };
  }
}
