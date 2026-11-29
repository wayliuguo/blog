import { createParamDecorator, ExecutionContext } from '@nestjs/common'

export interface AuthUserPayload {
    sub: number // 用户 ID
    username: string
    role: string
    departmentId: number | null
}

/** 从 JWT 解析结果里取当前用户：@AuthUser() 全量 / @AuthUser('sub') 取单字段 */
export const AuthUser = createParamDecorator(
    (field: keyof AuthUserPayload | undefined, ctx: ExecutionContext): AuthUserPayload | any => {
        const request = ctx.switchToHttp().getRequest()
        return field ? request.user?.[field] : request.user
    }
)
