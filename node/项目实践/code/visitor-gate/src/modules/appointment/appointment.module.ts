import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bull'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Visitor } from '../visitor/visitor.entity'
import { AppointmentController } from './appointment.controller'
import { ApprovalController } from './approval.controller'
import { AppointmentService } from './appointment.service'
import { Appointment } from './appointment.entity'

@Module({
    imports: [TypeOrmModule.forFeature([Appointment, Visitor]), BullModule.registerQueue({ name: 'gate-tasks' })],
    controllers: [AppointmentController, ApprovalController],
    providers: [AppointmentService],
    exports: [AppointmentService]
})
export class AppointmentModule {}
