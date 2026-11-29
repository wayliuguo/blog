'use strict'
var __decorate =
    (this && this.__decorate) ||
    function (decorators, target, key, desc) {
        var c = arguments.length,
            r = c < 3 ? target : desc === null ? (desc = Object.getOwnPropertyDescriptor(target, key)) : desc,
            d
        if (typeof Reflect === 'object' && typeof Reflect.decorate === 'function')
            r = Reflect.decorate(decorators, target, key, desc)
        else
            for (var i = decorators.length - 1; i >= 0; i--)
                if ((d = decorators[i])) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r
        return c > 3 && r && Object.defineProperty(target, key, r), r
    }
Object.defineProperty(exports, '__esModule', { value: true })
exports.PresenceService = void 0
const common_1 = require('@nestjs/common')
/**
 * 在线状态：userId -> 该用户的全部活跃 socket。
 * 一个用户开多个标签页就有多个连接；任一连接活着就算在线。
 */
let PresenceService = class PresenceService {
    constructor() {
        /** userId -> socketId 集合 */
        this.sockets = new Map()
        /** socketId -> userId（断线时反查用） */
        this.owners = new Map()
    }
    add(userId, socketId) {
        const set = this.sockets.get(userId) ?? new Set()
        set.add(socketId)
        this.sockets.set(userId, set)
        this.owners.set(socketId, userId)
    }
    /** 断开一个 socket；返回它归属的 userId（找不到返回 null） */
    remove(socketId) {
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
    isOnline(userId) {
        return this.sockets.has(userId)
    }
    /** 指定用户的全部活跃 socketId（私信定向投递用） */
    socketIdsOf(userId) {
        return [...(this.sockets.get(userId) ?? [])]
    }
    /** 当前在线用户 ID 列表 */
    onlineUserIds() {
        return [...this.sockets.keys()]
    }
    /** 在线人数 */
    onlineCount() {
        return this.sockets.size
    }
}
exports.PresenceService = PresenceService
exports.PresenceService = PresenceService = __decorate([(0, common_1.Injectable)()], PresenceService)
