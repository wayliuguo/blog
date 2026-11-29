# 项目实践 02 · 认证与 RBAC 数据权限

> 代码逐字来自 `code/visitor-gate/src/modules/auth` 与 `common/`。本篇实现：登录签发 JWT、三个全局 Guard 串成一道门、`@Roles()` 控制接口角色、`departmentId` 控制「员工只能看本部门预约」。

## Guard 链：三道门按顺序过

NestJS 的全局 Guard 按**注册顺序**执行。本项目的注册在 `app.module.ts` 与 `auth.module.ts` 两处，最终顺序是：

```ts
// app.module.ts —— 第一道门：限流
providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],

// auth.module.ts —— 第二、三道门：认证 → 授权
providers: [
  AuthService,
  JwtStrategy,
  { provide: APP_GUARD, useClass: JwtAuthGuard },
  { provide: APP_GUARD, useClass: RolesGuard },
],
```

为什么这个顺序：

1. **ThrottlerGuard 最先**：恶意流量不该消耗 JWT 验签和数据库查询
2. **JwtAuthGuard 次之**：先确认「你是谁」，把解析出的用户挂到 `request.user`
3. **RolesGuard 最后**：它依赖 `request.user.role`，没有认证结果就没法授权

> 踩坑：`ThrottlerGuard` 作为 APP_GUARD 注册前，必须先 `ThrottlerModule.forRoot(...)`——否则启动报 `Nest can't resolve dependencies of the ThrottlerGuard (THROTTLER:MODULE_OPTIONS)`。它需要的配置由 forRoot 提供。

## 登录：bcrypt 比对 + JWT 签发

```ts
// src/modules/auth/auth.service.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../user/user.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  /** 登录：查用户 → bcrypt 比对 → 签发 JWT（payload 带角色与部门，Guard 直接用） */
  async login(username: string, password: string) {
    // passwordHash 列 select: false，登录时必须显式 addSelect
    const user = await this.userRepo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.username = :username', { username })
      .getOne();
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('用户名或密码错误');

    const payload = {
      sub: user.id,
      username: user.username,
      role: user.role,
      departmentId: user.departmentId,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        username: user.username,
        realName: user.realName,
        role: user.role,
        departmentId: user.departmentId,
      },
    };
  }
}
```

三个细节：

1. **`select: false` 与 addSelect**：实体里 `passwordHash` 标了 `select: false`，平时任何查询都不带出哈希；登录时用 `addSelect` 显式取。宁可登录处麻烦一次，不让敏感列到处裸奔
2. **错误信息故意合并**：用户不存在和密码错误都返回同一句话——不向攻击者泄露「这个用户名存在」
3. **payload 里带 role 和 departmentId**：JWT 验签后 Guard 直接读，不用每个请求都查库。代价是改角色后要等 token 过期（2 小时）才生效——对本系统可接受；实时性要求高的场景把角色存 Redis 再查

对应实体（01 篇表设计的映射）：

```ts
// src/modules/user/user.entity.ts（节选）
@Entity('users')
export class User {
  @PrimaryGeneratedColumn({ type: 'int' })
  id!: number;

  @Column({ type: 'varchar', length: 64, unique: true })
  username!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 128, select: false })
  passwordHash!: string;

  /** employee / admin / guard */
  @Column({ type: 'varchar', length: 16 })
  role!: string;

  /**
   * 关系列：显式 @Column + 同名 @JoinColumn。
   * 门卫没有部门（NULL），数据权限按此划分。
   */
  @Column({ name: 'department_id', type: 'int', nullable: true })
  departmentId!: number | null;

  @ManyToOne(() => Department)
  @JoinColumn({ name: 'department_id' })
  department?: Department;
}
```

> 踩坑实录：`@JoinColumn({ name: 'department_id' })` 与 `@Column({ name: 'department_id' })` 的 **name 必须完全一致**。最初 JoinColumn 误写成别的列名，TypeORM 生成了第二个列映射，SELECT 直接报 `Unknown column 'u.departmentId'`。关系列的标准写法就是「显式 @Column + 同名 @JoinColumn」，两者缺一不可且必须同名。

## JWT 校验：Strategy 与全局 Guard

```ts
// src/modules/auth/jwt.strategy.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

/** JWT 校验策略：从 Authorization: Bearer 提取 token，验签后挂到 request.user */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? 'visitor-gate-dev-secret',
    });
  }

  async validate(payload: {
    sub: number;
    username: string;
    role: string;
    departmentId: number | null;
  }) {
    if (!payload?.sub) throw new UnauthorizedException();
    return payload; // 成为 request.user
  }
}
```

```ts
// src/modules/auth/guards/jwt-auth.guard.ts
import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';

/**
 * 全局认证守卫：所有接口默认要登录，@Public() 标记的接口跳过。
 * 通过 APP_GUARD 注册为全局，业务模块零配置即受保护。
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }
}
```

全局 Guard 的默认拒绝语义是这套设计的核心：**新写的 Controller 什么都不标，默认就是「要登录」**。需要公开的接口（health、login）显式 `@Public()`：

```ts
// src/common/decorators/public.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** 公开接口标记：跳过 JWT 认证（如 /api/health、/api/auth/login） */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
```

```ts
// src/health.controller.ts
@ApiTags('健康检查')
@Controller('health')
export class HealthController {
  /** 公开接口：@Public 跳过 JWT（部署探活用） */
  @Public()
  @Get()
  health() {
    return { status: 'ok', service: 'visitor-gate', ts: Date.now() };
  }
}
```

> 踩坑实录：`app.useLogger(app.get(Logger))` 会报 `Nest could not find Logger element`——Nest 内置 Logger 不是 DI 容器里的 provider，`app.get()` 拿不到。要用自定义 Logger 类（做法见协作平台 08 篇）才行；本项目为了聚焦认证，直接用默认日志。

## @Roles()：接口级授权

两个装饰器 + 一个 Guard 构成最小 RBAC：

```ts
// src/common/decorators/roles.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/** 接口角色白名单：@Roles('admin') 表示只有行政管理员可访问 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
```

```ts
// src/modules/auth/guards/roles.guard.ts
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../../common/decorators/roles.decorator';

/**
 * RBAC 守卫：读取 @Roles(...) 白名单与 request.user.role 比对。
 * 依赖 JwtAuthGuard 先执行（payload 里已有 role）。
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true; // 没标 @Roles 的接口：登录即可

    const { user } = context.switchToHttp().getRequest();
    if (!required.includes(user.role)) {
      throw new ForbiddenException(`该接口需要角色: ${required.join('/')}`);
    }
    return true;
  }
}
```

用法（审批流接口，03 篇展开业务）：

```ts
// src/modules/appointment/approval.controller.ts（节选）
@ApiTags('审批流')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('approvals')
export class ApprovalController {
  /** 通过审批 → 生成核销二维码的前置条件 */
  @Post(':id/approve')
  approve(@AuthUser() user: AuthUserPayload, @Param('id', ParseIntPipe) id: number) {
    return this.service.review(user, id, 'approve');
  }
}
```

`getAllAndOverride` 的意义：方法上的 `@Roles` 优先于类上的——类级标 `@Roles('admin')` 后，个别接口可以再标覆盖。

## @AuthUser()：把用户从 request 里拿出来

```ts
// src/common/decorators/auth-user.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUserPayload {
  sub: number; // 用户 ID
  username: string;
  role: string;
  departmentId: number | null;
}

/** 从 JWT 解析结果里取当前用户：@AuthUser() 全量 / @AuthUser('sub') 取单字段 */
export const AuthUser = createParamDecorator(
  (field: keyof AuthUserPayload | undefined, ctx: ExecutionContext): AuthUserPayload | any => {
    const request = ctx.switchToHttp().getRequest();
    return field ? request.user?.[field] : request.user;
  },
);
```

Controller 里的使用一目了然：

```ts
create(@AuthUser() user: AuthUserPayload, @Body() dto: CreateAppointmentDto) { ... }
detail(@AuthUser('sub') userId: number, @Param('id', ParseIntPipe) id: number) { ... }
```

## 数据权限：员工只能看本部门

RBAC 管「能不能调这个接口」，数据权限管「调了能看到哪些数据」。后者不能靠 Guard——它是**查询条件的拼接**，落在 Service 里：

```ts
// src/modules/appointment/appointment.service.ts（节选）
/**
 * 预约列表 + RBAC 数据权限：
 * - admin：全部部门
 * - employee：只看本部门
 * - guard：只看待核销（approved）
 */
async list(user: AuthUserPayload, query: QueryAppointmentDto) {
  const { page = 1, pageSize = 10, status, visitStartFrom, visitStartTo } = query;
  const qb = this.appointmentRepo
    .createQueryBuilder('a')
    .leftJoinAndSelect('a.visitor', 'v')
    .leftJoinAndSelect('a.host', 'h');

  if (user.role === 'employee') {
    qb.andWhere('a.departmentId = :dept', { dept: user.departmentId });
  } else if (user.role === 'guard') {
    qb.andWhere('a.status = :st', { st: APPOINTMENT_STATUS.APPROVED });
  }
  if (status) qb.andWhere('a.status = :status', { status });
  if (visitStartFrom) qb.andWhere('a.visitStart >= :from', { from: visitStartFrom });
  if (visitStartTo) qb.andWhere('a.visitStart <= :to', { to: visitStartTo });

  qb.orderBy('a.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
  const [items, total] = await qb.getManyAndCount();
  return { items, total, page, pageSize };
}
```

单条详情的归属校验是同一件事的另一个面：

```ts
// src/modules/appointment/appointment.service.ts（节选）
async detail(user: AuthUserPayload, id: number) {
  const appointment = await this.appointmentRepo.findOne({
    where: { id },
    relations: ['visitor', 'host'],
  });
  if (!appointment) throw new NotFoundException('预约不存在');
  this.assertVisible(user, appointment);
  return appointment;
}

/** 数据权限校验：员工只能看本部门预约，否则 403 */
private assertVisible(user: AuthUserPayload, appointment: Appointment) {
  if (user.role === 'employee' && appointment.departmentId !== user.departmentId) {
    throw new ForbiddenException('只能查看本部门的预约');
  }
}
```

两条铁律：

1. **列表过滤 + 单条校验必须成对出现**：只有列表过滤，用户拿着别的部门预约的 id 直接 GET /:id 就绕过去了
2. **数据权限的判断依据用 departmentId 而不是「逐条查用户表」**：JWT payload 里带什么，权限就按什么判——这正是 payload 设计的一部分

## 统一响应与统一异常

认证失败返回什么格式，由全局异常过滤器统一（不是每个接口自己拼）：

```ts
// src/common/filters/http-exception.filter.ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Response } from 'express';

/**
 * 统一异常过滤器：任何抛出的异常都转成 { code, message, data: null } 格式。
 * 业务异常抛 HttpException（带 status 与 message），未预期异常统一 500 且不泄露内部细节。
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = 500;
    let message = '服务器内部错误';
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      // ValidationPipe 的错误体是 { message: string[], ... } 数组，合并成一句话
      message =
        typeof body === 'string'
          ? body
          : Array.isArray((body as any).message)
            ? (body as any).message.join('; ')
            : ((body as any).message ?? message);
    } else {
      this.logger.error('未预期异常', exception instanceof Error ? exception.stack : String(exception));
    }

    response.status(status).json({ code: status, message, data: null });
  }
}
```

```ts
// src/common/interceptors/transform.interceptor.ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** 统一响应包装：Controller 返回什么，都包成 { code, message, data } */
@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map((data) => ({ code: 0, message: 'ok', data })));
  }
}
```

在入口注册（Filter 先于 Interceptor，保证 Interceptor 里抛的异常也能被捕获）：

```ts
// src/main.ts（节选）
app.useGlobalPipes(
  new ValidationPipe({
    whitelist: true, // 剔除 DTO 未声明的字段，防止恶意字段覆写
    transform: true, // 按装饰器类型自动转换
  }),
);
app.useGlobalFilters(new HttpExceptionFilter());
app.useGlobalInterceptors(new TransformInterceptor());
```

`whitelist: true` 值得单独强调：DTO 没声明的字段（比如恶意塞进来的 `status: 'approved'`）会被直接剔除——**校验管道就是第一层数据权限**。

## e2e 验证

```text
✓ 01 health 200
✓ 02 四角色登录拿到 token
✓ 03 profile 带部门与角色
✓ 07 跨部门员工看不到该预约（数据权限）   ← employee02(行政部) 列表里没有技术部的预约
✓ 08 员工调审批接口被 RBAC 拒绝(403)     ← employee01 调 /approvals/:id/approve
```

---

下一篇：[03 访客预约与审批流](./03%20访客预约与审批流.md)——事务、状态机与并发审批防重，全项目业务最重的一篇。
