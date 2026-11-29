import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bull'
import { TypeOrmModule } from '@nestjs/typeorm'
import { RedisModule } from '../../shared/redis/redis.module'
import { Appointment } from '../appointment/appointment.entity'
import { CheckinController } from './checkin.controller'
import { CheckinService } from './checkin.service'
import { CheckinRecord } from './checkin-record.entity'

@Module({
    imports: [
        TypeOrmModule.forFeature([Appointment, CheckinRecord]),
        RedisModule,
        BullModule.registerQueue({ name: 'gate-tasks' })
    ],
    controllers: [CheckinController],
    providers: [CheckinService]
})
export class CheckinModule {}
