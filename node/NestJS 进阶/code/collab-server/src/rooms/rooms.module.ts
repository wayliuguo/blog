import { Module } from '@nestjs/common'
import { RoomsController } from './rooms.controller'
import { RoomService } from './room.service'
import { RateLimitModule } from '../ratelimit/ratelimit.module'

/** 房间域：RoomService 是全站都要用的「源数据管家」，所以 exports 出去 */
@Module({
    imports: [RateLimitModule], // 建房限流 Guard 需要注入 RateLimitService
    controllers: [RoomsController],
    providers: [RoomService],
    exports: [RoomService]
})
export class RoomsModule {}
