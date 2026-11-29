import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator'
import { Type } from 'class-transformer'

export class CreateAppointmentDto {
    /** 访客：已建档传 visitorId，新访客传 visitor 信息 */
    @IsOptional()
    @IsInt()
    @Min(1)
    visitorId?: number

    @IsOptional()
    @IsString()
    @MinLength(2)
    visitorName?: string

    @IsOptional()
    @IsString()
    visitorPhone?: string

    @IsString()
    @MinLength(2)
    @MaxLength(255)
    purpose!: string

    /** 到访时段：ISO 字符串 */
    @IsDateString()
    visitStart!: string

    @IsDateString()
    visitEnd!: string
}
