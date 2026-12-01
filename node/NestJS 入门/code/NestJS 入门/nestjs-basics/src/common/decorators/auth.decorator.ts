import { applyDecorators, UseGuards } from '@nestjs/common'
import { AuthGuard } from '../guards/auth.guard'
import { Roles } from './roles.decorator'
import { RolesGuard } from '../guards/roles.guard'

// 组合装饰器：把「登录 + 角色」两个横切关注点收拢成一个语义化装饰器
// 用法：@Auth('admin') 一步顶 @UseGuards(AuthGuard, RolesGuard) + @Roles('admin') 两步
export function Auth(...roles: string[]) {
    if (roles.length === 0) {
        // 不传角色 = 只要登录
        return applyDecorators(UseGuards(AuthGuard))
    }
    return applyDecorators(UseGuards(AuthGuard, RolesGuard), Roles(...roles))
}
