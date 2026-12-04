import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../redis/redis.service';
import { Role } from './auth.types';

interface SessionInfo {
  jti: string;
  createdAt: string;
  lastRefreshAt: string;
}

const DEMO_USERS: Record<
  string,
  { password: string; userId: string; role: Role }
> = {
  admin: { password: '123456', userId: '1000', role: 'admin' },
  zhangsan: { password: '123456', userId: '1001', role: 'user' },
};

// 双 Token + 多设备会话：
// access token（15 分钟，无状态，不带存储）+ refresh token（7 天，会话登记在 Redis）
// 每个设备一条会话（Redis Hash 字段 = deviceId），支持单设备登出、全设备下线、重放检测
@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  private sessionsKey(userId: string) {
    return `topics:sessions:${userId}`;
  }

  private sign(
    userId: string,
    deviceId: string,
    type: 'access' | 'refresh',
    jti: string,
    role: Role,
  ) {
    const ttl =
      type === 'access'
        ? this.config.get<number>('jwt.accessTtl')
        : this.config.get<number>('jwt.refreshTtl');
    return this.jwt.signAsync(
      { sub: userId, deviceId, type, jti, role },
      { secret: this.config.get<string>('jwt.secret'), expiresIn: ttl },
    );
  }

  async login(userName: string, password: string, deviceId: string) {
    const user = DEMO_USERS[userName];
    if (!user || user.password !== password)
      throw new UnauthorizedException('用户名或密码错误');

    const refreshJti = randomUUID();
    const accessToken = await this.sign(
      user.userId,
      deviceId,
      'access',
      randomUUID(),
      user.role,
    );
    const refreshToken = await this.sign(
      user.userId,
      deviceId,
      'refresh',
      refreshJti,
      user.role,
    );

    // 登记会话：一个设备一条，重复登录同设备会覆盖旧会话
    await this.redis.client.hset(
      this.sessionsKey(user.userId),
      deviceId,
      JSON.stringify({
        jti: refreshJti,
        createdAt: new Date().toISOString(),
        lastRefreshAt: new Date().toISOString(),
      } satisfies SessionInfo),
    );

    return {
      userId: user.userId,
      deviceId,
      accessToken,
      refreshToken,
      accessExpiresIn: 900,
    };
  }

  // 刷新：校验 refresh token → 会话 jti 匹配 → 旋转出新的 access + refresh
  async refresh(refreshToken: string) {
    const payload = await this.jwt
      .verifyAsync<{
        sub: string;
        deviceId: string;
        type: string;
        jti: string;
        role: Role;
      }>(refreshToken, { secret: this.config.get<string>('jwt.secret') })
      .catch(() => {
        throw new UnauthorizedException('refresh token 无效或已过期');
      });
    if (payload.type !== 'refresh')
      throw new UnauthorizedException('必须用 refresh token 刷新');

    const raw = await this.redis.client.hget(
      this.sessionsKey(payload.sub),
      payload.deviceId,
    );
    if (!raw) throw new UnauthorizedException('会话已注销，请重新登录');

    const session = JSON.parse(raw) as SessionInfo;
    if (session.jti !== payload.jti) {
      // 重放检测：旧 refresh token 再次使用 → 疑似泄露，该设备会话下线
      await this.redis.client.hdel(
        this.sessionsKey(payload.sub),
        payload.deviceId,
      );
      throw new UnauthorizedException('检测到 refresh token 重放，会话已撤销');
    }

    const newJti = randomUUID();
    const accessToken = await this.sign(
      payload.sub,
      payload.deviceId,
      'access',
      randomUUID(),
      payload.role,
    );
    const newRefreshToken = await this.sign(
      payload.sub,
      payload.deviceId,
      'refresh',
      newJti,
      payload.role,
    );
    await this.redis.client.hset(
      this.sessionsKey(payload.sub),
      payload.deviceId,
      JSON.stringify({
        jti: newJti,
        createdAt: session.createdAt,
        lastRefreshAt: new Date().toISOString(),
      } satisfies SessionInfo),
    );
    return {
      userId: payload.sub,
      deviceId: payload.deviceId,
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  // 单设备登出：只删该设备的会话字段
  async logout(userId: string, deviceId: string) {
    const removed = await this.redis.client.hdel(
      this.sessionsKey(userId),
      deviceId,
    );
    return { userId, deviceId, loggedOut: removed > 0 };
  }

  // 查看某用户当前在线的设备列表
  async sessions(userId: string) {
    const raw = await this.redis.client.hgetall(this.sessionsKey(userId));
    return Object.entries(raw).map(([deviceId, info]) => ({
      deviceId,
      ...(JSON.parse(info) as SessionInfo),
    }));
  }

  async verifyAccess(authorization?: string) {
    if (!authorization?.startsWith('Bearer '))
      throw new UnauthorizedException('缺少 Bearer token');
    const payload = await this.jwt
      .verifyAsync<{ sub: string; deviceId: string; type: string }>(
        authorization.slice(7),
        { secret: this.config.get<string>('jwt.secret') },
      )
      .catch(() => {
        throw new UnauthorizedException('access token 无效或已过期');
      });
    if (payload.type !== 'access')
      throw new UnauthorizedException('需要 access token');
    return { userId: payload.sub, deviceId: payload.deviceId };
  }
}
