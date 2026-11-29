import { PresenceService } from '../src/ws/presence.service'

describe('PresenceService（纯内存单测）', () => {
    let presence: PresenceService

    beforeEach(() => {
        presence = new PresenceService()
    })

    it('同一用户多端在线，任一连接活着就算在线', () => {
        presence.add(1, 'socket-a')
        presence.add(1, 'socket-b')
        presence.add(2, 'socket-c')

        expect(presence.onlineCount()).toBe(2)
        expect(presence.isOnline(1)).toBe(true)
        expect(presence.socketIdsOf(1).sort()).toEqual(['socket-a', 'socket-b'])
    })

    it('断开一个 socket，用户还有其他连接时仍在线', () => {
        presence.add(1, 'socket-a')
        presence.add(1, 'socket-b')

        const owner = presence.remove('socket-a')

        expect(owner).toBe(1)
        expect(presence.isOnline(1)).toBe(true)
        expect(presence.onlineCount()).toBe(1)
    })

    it('断开最后一个 socket，用户才算离线', () => {
        presence.add(1, 'socket-a')
        presence.remove('socket-a')

        expect(presence.isOnline(1)).toBe(false)
        expect(presence.onlineCount()).toBe(0)
        expect(presence.remove('不存在的socket')).toBeNull()
    })

    it('socketIdsOf 对未知用户返回空数组', () => {
        expect(presence.socketIdsOf(999)).toEqual([])
    })
})
