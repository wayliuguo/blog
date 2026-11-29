import { Injectable } from '@nestjs/common'

/**
 * 在线状态：userId -> 该用户的全部活跃 socket。
 * 一个用户开多个标签页就有多个连接；任一连接活着就算在线。
 */
@Injectable()
export class PresenceService {
    /** userId -> socketId 集合 */
    private readonly sockets = new Map<number, Set<string>>()
    /** socketId -> userId（断线时反查用） */
    private readonly owners = new Map<string, number>()

    add(userId: number, socketId: string): void {
        const set = this.sockets.get(userId) ?? new Set<string>()
        set.add(socketId)
        this.sockets.set(userId, set)
        this.owners.set(socketId, userId)
    }

    /** 断开一个 socket；返回它归属的 userId（找不到返回 null） */
    remove(socketId: string): number | null {
        const userId = this.owners.get(socketId)
        if (userId === undefined) return null
        this.owners.delete(socketId)
        const set = this.sockets.get(userId)
        if (set) {
            set.delete(socketId)
            if (set.size === 0) this.sockets.delete(userId)
        }
        return userId
    }

    /** 指定用户当前是否在线 */
    isOnline(userId: number): boolean {
        return this.sockets.has(userId)
    }

    /** 指定用户的全部活跃 socketId（私信定向投递用） */
    socketIdsOf(userId: number): string[] {
        return [...(this.sockets.get(userId) ?? [])]
    }

    /** 当前在线用户 ID 列表 */
    onlineUserIds(): number[] {
        return [...this.sockets.keys()]
    }

    /** 在线人数 */
    onlineCount(): number {
        return this.sockets.size
    }
}
