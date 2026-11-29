import { Module } from '@nestjs/common'
import { GateGateway } from './gate.gateway'
import { AuthModule } from '../auth/auth.module'

@Module({
    imports: [AuthModule],
    providers: [GateGateway]
})
export class WsModule {}
