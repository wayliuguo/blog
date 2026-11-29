import { Module } from '@nestjs/common'
import { RoomsModule } from '../rooms/rooms.module'
import { RateLimitModule } from '../ratelimit/ratelimit.module'
import { AuthModule } from '../auth/auth.module'
import { NotifyModule } from '../notify/notify.module'
import { MessageQueueModule } from '../queue/queue.module'
import { PresenceModule } from './presence.module'
import { ChatGateway } from './ws.gateway'

@Module({
    imports: [PresenceModule, AuthModule, NotifyModule, RoomsModule, RateLimitModule, MessageQueueModule],
    providers: [ChatGateway]
})
export class WsModule {}
