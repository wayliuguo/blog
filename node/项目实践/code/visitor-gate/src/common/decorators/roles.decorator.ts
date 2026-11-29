import { SetMetadata } from '@nestjs/common'

export const ROLES_KEY = 'roles'

/** 接口角色白名单：@Roles('admin') 表示只有行政管理员可访问 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles)
