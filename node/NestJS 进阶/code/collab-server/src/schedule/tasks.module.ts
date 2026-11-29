import { Module } from '@nestjs/common'
import { NotifyModule } from '../notify/notify.module'
import { RoomsModule } from '../rooms/rooms.module'
import { PresenceModule } from '../ws/presence.module'
import { StatsController, StatsTask } from './stats.task'

/** 后台任务域：定时统计与房间治理（第 2 篇） */
@Module({
    imports: [NotifyModule, RoomsModule, PresenceModule],
    controllers: [StatsController],
    providers: [StatsTask]
})
export class TasksModule {}
