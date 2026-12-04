import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, Role } from '../../modules/auth/auth.types';

interface AuthenticatedRequest {
  headers: { authorization?: string };
  user?: AuthUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer '))
      throw new UnauthorizedException('缺少 Bearer token');

    const payload = await this.jwt
      .verifyAsync<{
        sub: string;
        deviceId: string;
        type: string;
        role: Role;
      }>(authorization.slice(7), {
        secret: this.config.get<string>('jwt.secret'),
      })
      .catch(() => {
        throw new UnauthorizedException('access token 无效或已过期');
      });
    if (payload.type !== 'access')
      throw new UnauthorizedException('需要 access token');

    request.user = {
      userId: payload.sub,
      deviceId: payload.deviceId,
      role: payload.role,
    };
    return true;
  }
}
