import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bull'
import { RoomsModule } from '../rooms/rooms.module'
import { PresenceModule } from '../ws/presence.module'
import { MessageQueueService } from './message-queue.service'
import { MessageProcessor } from './message.processor'
import { QueueController } from './queue.controller'

/**
 * 队列域：BullModule.forRoot（全局连接配置）已在 AppModule 注册一次，
 * 这里 registerQueue 拿到 'chat-messages' 队列的注入令牌。
 * 消费者（MessageProcessor）需要 RoomService 与 PresenceService 算离线信箱；
 * 网关（WsModule）反过来依赖生产者 —— 方向一致，没有环。
 */
@Module({
    imports: [BullModule.registerQueue({ name: 'chat-messages' }), RoomsModule, PresenceModule],
    controllers: [QueueController],
    providers: [MessageQueueService, MessageProcessor],
    exports: [MessageQueueService]
})
export class MessageQueueModule {}
