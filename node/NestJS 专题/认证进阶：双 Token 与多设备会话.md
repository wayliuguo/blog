# 认证进阶：双 Token 与多设备会话

单 Token 方案（一个长效 JWT 打天下）有两个结构性缺陷：**过期时间长**（泄露后攻击窗口大），**无法主动失效**（JWT 无状态，改密码也踢不掉已签发的 token）。双 Token 方案用两个 token 分工解决：**access token**（15 分钟，无状态，泄露窗口小）+ **refresh token**（7 天，但在服务端登记会话，随时可撤销）。

## 方案全景

| | access token | refresh token |
| --- | --- | --- |
| 有效期 | 15 分钟 | 7 天 |
| 载荷 | `sub` + `deviceId` + `type` + `jti` | 同左（`type: 'refresh'`） |
| 服务端存储 | 不存（无状态校验） | Redis Hash 登记会话 |
| 用途 | 每个请求带上，验证身份 | 只用来换新 token |
| 撤销 | 到期自然失效 | 删会话即撤销 |

会话存储选 Redis Hash：key 是 `topics:sessions:{userId}`，**field 是设备标识**，value 是该设备的会话信息——一个用户多台设备天然就是多个 field，单设备登出 = 删一个 field，全设备下线 = 删整个 key。这正是 Redis 集成篇里「按字段更新就用 Hash」的选型。

## 签发：登录

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/auth/auth.service.ts`

```ts
const DEMO_USERS: Record<string, { password: string; userId: string }> = {
  zhangsan: { password: '123456', userId: '1001' },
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
  ) {
    const ttl =
      type === 'access'
        ? this.config.get<number>('jwt.accessTtl')
        : this.config.get<number>('jwt.refreshTtl');
    return this.jwt.signAsync(
      { sub: userId, deviceId, type, jti },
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
    );
    const refreshToken = await this.sign(
      user.userId,
      deviceId,
      'refresh',
      refreshJti,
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
```

`sign` 把四种声明打进 payload：`sub`（用户）、`deviceId`（设备）、`type`（token 种类）、`jti`（token 唯一 ID）。`jti` 是重放检测的钥匙——refresh token 每次「旋转」都换新 `jti`，服务端会话里只存最新的那个。

解码一个真实签发的 access token 看看 payload（JWT 三段式：header.payload.signature，前两段 base64 可直接解码）：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"zhangsan\",\"password\":\"123456\",\"deviceId\":\"iPhone-15\"}" http://localhost:3001/auth/login
```

```
{"code":0,"data":{"userId":"1001","deviceId":"iPhone-15","accessToken":"eyJhbGciOiJIUzI1NiIs…（完整 JWT 过长，截断展示）","refreshToken":"eyJhbGciOiJIUzI1NiIs…（截断展示）","accessExpiresIn":900},"message":"success"}
```

access token 的 payload 解出来是：

```json
{
  "sub": "1001",
  "deviceId": "iPhone-15",
  "type": "access",
  "jti": "85caf2cf-9df5-4be7-9c67-113a434f39ef",
  "iat": 1796218260,
  "exp": 1796219160
}
```

`exp - iat = 900`，15 分钟。`type: 'access'` 让两种 token 不可混用——refresh 接口会检查 type。

模块装配只是注册 JwtModule（secret 从配置读）：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/auth/auth.module.ts`

```ts
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.secret'),
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
```

## 刷新：token 旋转

access 过期后用 refresh 换一对新的，旧 refresh **同时作废**（旋转，rotation）：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/auth/auth.service.ts`

```ts
  // 刷新：校验 refresh token → 会话 jti 匹配 → 旋转出新的 access + refresh
  async refresh(refreshToken: string) {
    const payload = await this.jwt
      .verifyAsync<{
        sub: string;
        deviceId: string;
        type: string;
        jti: string;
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
      // 重放检测：旧 refresh token 再次使用 → 疑似泄露，全设备下线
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
    );
    const newRefreshToken = await this.sign(
      payload.sub,
      payload.deviceId,
      'refresh',
      newJti,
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
```

刷新的校验链：**签名有效 → type 是 refresh → 会话存在 → jti 匹配**，四道关全过才发新 token。旋转的价值在 `jti` 比对：服务端只认「最新的那个 refresh token」，旧 token 再来一次就说明——要么客户端丢了新 token，要么有人截获了旧 token。无论哪种，都当泄露处理。

## 重放检测与撤销

jti 不匹配时直接**删会话**（该设备下线）并返回 401——攻击者用截获的旧 token 重放一次，会话就没了，真用户下次刷新也得重新登录（宁可错杀，泄露面前保守是对的）。

单设备登出与会话查询：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/auth/auth.service.ts`

```ts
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
```

`verifyAccess` 是 access token 的校验入口（演示经 `GET /auth/me` 暴露），接入正式项目时把这段逻辑搬进守卫即可。注意 `hdel` 的返回值：0 表示 field 本就不存在，`loggedOut: false`——重复登出是幂等的。

## 实测：完整闭环

**登录 iPhone-15 与 iPad-Pro 两台设备**，一个用户两条会话：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"zhangsan\",\"password\":\"123456\",\"deviceId\":\"iPhone-15\"}" http://localhost:3001/auth/login
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"zhangsan\",\"password\":\"123456\",\"deviceId\":\"iPad-Pro\"}" http://localhost:3001/auth/login
```

```
{"code":0,"data":{"userId":"1001","deviceId":"iPhone-15","accessToken":"…","refreshToken":"…","accessExpiresIn":900},"message":"success"}
{"code":0,"data":{"userId":"1001","deviceId":"iPad-Pro","accessToken":"…","refreshToken":"…","accessExpiresIn":900},"message":"success"}
```

```bash
curl "http://localhost:3001/auth/sessions?userId=1001"
```

```
{"code":0,"data":[{"deviceId":"iPhone-15","jti":"56bab39f-7ef9-4752-badd-44c5de80f30c","createdAt":"2026-12-02T13:31:00.145Z","lastRefreshAt":"2026-12-02T13:31:00.145Z"},{"deviceId":"iPad-Pro","jti":"cdce51c3-67f9-4eb6-a0da-3c76a210e4ca","createdAt":"2026-12-02T13:31:00.179Z","lastRefreshAt":"2026-12-02T13:31:00.179Z"}],"message":"success"}
```

Hash 的两个 field 就是两台设备，互不干扰。

**access token 校验**——有效时返回身份，缺失时 401：

```bash
curl -H "Authorization: Bearer <accessToken>" http://localhost:3001/auth/me
```

```
{"code":0,"data":{"userId":"1001","deviceId":"iPhone-15"},"message":"success"}
```

```bash
curl http://localhost:3001/auth/me
```

```
{"code":401,"message":"缺少 Bearer token","timestamp":"2026-12-02T13:29:53.541Z","path":"/auth/me"}
```

**刷新旋转**——iPhone-15 用 refresh token 换新：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"refreshToken\":\"<refreshToken>\"}" http://localhost:3001/auth/refresh
```

```
{"code":0,"data":{"userId":"1001","deviceId":"iPhone-15","accessToken":"…（新的）","refreshToken":"…（新的）"},"message":"success"}
```

会话里 iPhone-15 的 `jti` 已换成新值，`lastRefreshAt` 也更新了（`createdAt` 不变——会话年龄与 token 轮换是两回事）：

```bash
curl "http://localhost:3001/auth/sessions?userId=1001"
```

```
{"code":0,"data":[{"deviceId":"iPhone-15","jti":"dce80bc3-7270-4d0d-bb89-d1e9529d0334","createdAt":"2026-12-02T13:31:00.145Z","lastRefreshAt":"2026-12-02T13:31:00.202Z"},{"deviceId":"iPad-Pro","jti":"cdce51c3-67f9-4eb6-a0da-3c76a210e4ca","createdAt":"2026-12-02T13:31:00.179Z","lastRefreshAt":"2026-12-02T13:31:00.179Z"}],"message":"success"}
```

**重放检测**——故意用旋转前的旧 refresh token 再刷一次：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"refreshToken\":\"<旧的 refreshToken>\"}" http://localhost:3001/auth/refresh
```

```
{"code":401,"message":"检测到 refresh token 重放，会话已撤销","timestamp":"2026-12-02T13:31:00.216Z","path":"/auth/refresh"}
```

会话当场被删，旋转发出去的新 refresh token 也失效了：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"refreshToken\":\"<旋转后的新 refreshToken>\"}" http://localhost:3001/auth/refresh
```

```
{"code":401,"message":"会话已注销，请重新登录","timestamp":"2026-12-02T13:31:00.222Z","path":"/auth/refresh"}
```

**单设备登出**——iPad-Pro 登出，`loggedOut: true`：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userId\":\"1001\",\"deviceId\":\"iPad-Pro\"}" http://localhost:3001/auth/logout
```

```
{"code":0,"data":{"userId":"1001","deviceId":"iPad-Pro","loggedOut":true},"message":"success"}
```

```bash
curl "http://localhost:3001/auth/sessions?userId=1001"
```

```
{"code":0,"data":[],"message":"success"}
```

会话清空（iPhone-15 在重放检测时已被撤销 + iPad-Pro 主动登出），多设备会话从建立到回收的完整生命周期走完。

## 接入真实项目的改造清单

本工程为了可演示做了简化，接入真实项目时：

1. **`DEMO_USERS` 换真实用户表**，密码用 bcrypt 哈希比对，登录加失败次数限制；
2. **`verifyAccess` 进守卫**：用 `nest g gu` 生成 JwtAuthGuard 注册全局，`@Public()` 装饰免登录路由；
3. **refresh token 放 HttpOnly Cookie**（前端 JS 读不到，XSS 偷不走），加 SameSite 防 CSRF；
4. **分布式部署**时 jwt secret 走密钥管理服务，Redis 会话天然多实例共享。

与项目实践板块访客系统的单 Token 方案对比：单 Token 胜在简单（一个 localStorage 字符串搞定），双 Token 胜在「15 分钟泄露窗口 + 服务端可撤销」——要做多设备管理、异地登录提醒、风控踢人的产品，双 Token 是起点。
