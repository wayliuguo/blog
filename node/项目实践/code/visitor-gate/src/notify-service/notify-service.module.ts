import { Module } from '@nestjs/common'
import { NotifyController } from './notify.controller'
import { NotifyHealthController } from './notify-health.controller'
import { CounterModule } from './counter.service'

/**
 * 通知服务模块：独立进程，与主应用无直接依赖关系。
 * HTTP 端口只挂观测接口，业务消息全走 TCP MessagePattern。
 */
@Module({
    imports: [CounterModule],
    controllers: [NotifyController, NotifyHealthController]
})
export class NotifyServiceModule {}
