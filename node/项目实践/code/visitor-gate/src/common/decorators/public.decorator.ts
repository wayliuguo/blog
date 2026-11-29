import { SetMetadata } from '@nestjs/common'

export const IS_PUBLIC_KEY = 'isPublic'

/** 公开接口标记：跳过 JWT 认证（如 /api/health、/api/auth/login） */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)
