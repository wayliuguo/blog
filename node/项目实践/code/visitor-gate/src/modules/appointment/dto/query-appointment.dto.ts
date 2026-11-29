import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsDateString, Min } from 'class-validator'

/** 列表筛选：状态 + 时间范围 + 分页。数据权限（部门范围）由 Service 按角色注入 */
export class QueryAppointmentDto {
    @IsOptional()
    @IsIn(['pending', 'approved', 'rejected', 'checked_in', 'expired', 'archived'])
    status?: string

    @IsOptional()
    @IsDateString()
    visitStartFrom?: string

    @IsOptional()
    @IsDateString()
    visitStartTo?: string

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page: number = 1

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    pageSize: number = 10
}
