import { Controller, Get, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common'
import { RoomService } from './room.service'
import { RoomCreateRateLimitGuard } from '../ratelimit/rate-limit.guard'

@Controller('rooms')
export class RoomsController {
    constructor(private readonly rooms: RoomService) {}

    /** 建房。跨平台限流 Guard：POST 每 IP 10s 最多 5 次（第 5 篇实现） */
    @Post()
    @UseGuards(RoomCreateRateLimitGuard)
    async create(@Query('name') name: string, @Query('ownerId') ownerId: string, @Query('temp') temp: string) {
        const meta = await this.rooms.create(name ?? `房间-${Date.now()}`, Number(ownerId ?? 0), temp === '1')
        return meta
    }

    /** 聚合视图：第 4 篇演示 Cache Aside 与写路径失效 */
    @Get(':id/full')
    async full(@Param('id') id: string) {
        const full = await this.rooms.getFull(id)
        if (!full) throw new NotFoundException(`房间 ${id} 不存在`)
        return full
    }

    /** 历史消息：由第 3 篇的队列消费者写入 */
    @Get(':id/messages')
    async messages(@Param('id') id: string, @Query('limit') limit: string) {
        return this.rooms.readMessages(id, Number(limit ?? 20))
    }

    @Get()
    async list() {
        const ids = await this.rooms.listIds()
        const metas = await Promise.all(ids.map(id => this.rooms.getMeta(id)))
        return metas.filter(Boolean)
    }
}
