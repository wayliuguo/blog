import { Controller } from '@nestjs/common'
import { MessagePattern, Payload } from '@nestjs/microservices'
import { CounterService } from './counter.service'

/**
 * 通知服务的消息处理器（TCP 微服务）。
 * MessagePattern 是 microservices 的路由：主应用 ClientProxy.send('notify.send') 对应这里。
 */
@Controller()
export class NotifyController {
    constructor(private readonly counter: CounterService) {}

    @MessagePattern('notify.send')
    send(@Payload() data: { type: string; userId: number; appointmentId: number; content: string }) {
        // 真实项目在这里接短信网关 / 站内信落库 / 邮件；演示版打印 + 计数
        console.log('[notify-service] 收到通知:', JSON.stringify(data))
        this.counter.increase(data.type)
        return { delivered: true, type: data.type }
    }
}
