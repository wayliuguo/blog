import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ROLES_KEY } from '../../../common/decorators/roles.decorator'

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
            context.getClass()
        ])
        if (!required?.length) return true // 没标 @Roles 的接口：登录即可

        const { user } = context.switchToHttp().getRequest()
        if (!required.includes(user.role)) {
            throw new ForbiddenException(`该接口需要角色: ${required.join('/')}`)
        }
        return true
    }
}
