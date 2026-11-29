import { Controller, Get } from '@nestjs/common'
import { CounterService } from './counter.service'

/** HTTP 观测口：e2e 通过它验证消息确实投递到了通知服务 */
@Controller('notify')
export class NotifyHealthController {
    constructor(private readonly counter: CounterService) {}

    @Get('sent')
    sent() {
        return this.counter.all()
    }
}
