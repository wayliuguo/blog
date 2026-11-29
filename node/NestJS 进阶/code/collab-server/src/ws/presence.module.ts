import { Module } from '@nestjs/common'
import { PresenceService } from './presence.service'

/** 在线状态独立成模块：网关、队列消费者、定时任务都要用，且不依赖任何业务模块（无环） */
@Module({
    providers: [PresenceService],
    exports: [PresenceService]
})
export class PresenceModule {}
