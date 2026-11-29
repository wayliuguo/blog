import { Controller, Get } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { Public } from './common/decorators/public.decorator'

@ApiTags('健康检查')
@Controller('health')
export class HealthController {
    /** 公开接口：@Public 跳过 JWT（部署探活用） */
    @Public()
    @Get()
    health() {
        return { status: 'ok', service: 'visitor-gate', ts: Date.now() }
    }
}
