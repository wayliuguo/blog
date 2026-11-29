# 协作平台 01 WebSocket 网关与在线状态

从本篇开始是「实时协作平台」八连——**一个项目持续演进，把八个生产专题串讲完**：WebSocket → 定时任务 → 消息队列 → 缓存 → 限流 → 微服务 → 自动化测试 → 日志。每一篇都基于同一个配套工程 `code/collab-server`，代码逐字来自工程、输出逐字来自真实运行的 e2e。

> 电商三连（前三篇）讲的是「NestJS 怎么管好 HTTP 业务」；这个系列讲「NestJS 怎么长出 HTTP 之外的能力」。协作平台的核心链路是：**用户连接 → 进房间 → 发消息 → 房间广播 + 异步落库 → 在线统计**，八个专题分别在这条链路上做加固。

## 需求与模块划分

一个多人聊天协作平台，本篇先立起实时层：**连接时鉴权、多端在线状态、房间进出、消息广播、私信、HTTP 接口触发广播**。

工程最终形态的模块结构（本篇只讲实时层，其余模块各归各篇）：

```
src/
├─ main.ts                    启动：HTTP 3100 + TCP 微服务 3201（第 6 篇）
├─ app.module.ts              全站装配（8 篇收拢后的最终形态）
├─ common/app-logger.ts       结构化日志（第 8 篇）
├─ redis/redis.module.ts      全局 Redis 客户端（第 3/4/5 篇共用）
├─ auth/                      JWT 签发与验签（HTTP 与 WS 共用）     ← 本篇
├─ notify/                    广播服务 NotificationService          ← 本篇
├─ ws/
│  ├─ presence.module.ts      在线状态独立模块（无环）              ← 本篇
│  ├─ presence.service.ts     userId ↔ socket 双向映射              ← 本篇
│  └─ ws.gateway.ts           ChatGateway：连接鉴权/进房/消息/私信   ← 本篇
├─ rooms/                     房间源数据（Redis 哈希+集合，第 4 篇展开）
├─ queue/                     Bull 消息队列（第 3 篇）
├─ ratelimit/                 固定窗口限流（第 5 篇）
├─ schedule/                  定时任务（第 2 篇）
└─ remote/                    TCP 微服务拆分（第 6 篇）
```

模块依赖的方向要提前画好：`WsModule → {PresenceModule, AuthModule, NotifyModule, RoomsModule, RateLimitModule, MessageQueueModule}`，全部向下、没有环。**PresenceService 单独成模块**不是洁癖——第 3 篇的队列消费者要算「离线成员」，第 2 篇的定时任务要数「在线人数」，它们都只要在线状态、不需要网关；如果 PresenceService 藏在 WsModule 里，消费者依赖它就会形成环。

## Gateway 三个生命周期钩子

NestJS 用 `@WebSocketGateway()` 把一个普通类变成 socket.io 网关，注册进 providers 即生效，支持 `OnGatewayInit` / `OnGatewayConnection` / `OnGatewayDisconnect` 三个钩子：

```ts
@WebSocketGateway({ cors: { origin: '*' } })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server

    /** 把 server 交给 NotificationService，HTTP/定时任务才能广播 */
    afterInit(server: Server): void {
        this.notification.setServer(server)
        this.logger.log('网关初始化完成，NotificationService 已接管 server')
    }
```

三个钩子的执行时机和用途：

| 钩子 | 时机 | 典型用途 |
| --- | --- | --- |
| `afterInit(server)` | 服务启动、io 实例就绪后（一次性） | 拿到 server 交给别的服务；加载配置 |
| `handleConnection(client)` | 每个客户端连接建立时 | **连接时鉴权**、挂用户信息、计入在线 |
| `handleDisconnect(client)` | 每个连接断开时 | 出在线名单、广播离线、清理资源 |

`@WebSocketServer()` 是依赖注入的另一种形态：socket.io 的 `Server` 实例由框架在 `afterInit` 之前填进来，网关内部想广播就用它。

## 连接时鉴权：把 token 验在握手阶段

HTTP 侧有守卫，WS 侧最朴素的等价物是**在 `handleConnection` 里验 token，验不过直接踢**：

```ts
async handleConnection(client: Socket): Promise<void> {
    try {
        const token = client.handshake.auth?.token
        if (!token) throw new Error('缺少 token')
        const user = this.tokenService.verify(token)
        client.data.user = { id: user.sub, name: user.name }
    } catch {
        this.logger.warn(`连接 ${client.id} 鉴权失败，踢下线`)
        client.emit('authError', 'token 无效或缺失')
        client.disconnect(true)
        return
    }
    this.presence.add(client.data.user.id, client.id)
    this.notification.emitAll('presence:online', {
        userId: client.data.user.id,
        onlineCount: this.presence.onlineCount()
    })
    this.logger.log(`用户 ${client.data.user.name}(${client.data.user.id}) 上线，socket=${client.id}`)
}
```

两个值得说的点：

- **验签与 HTTP 共用同一个 `TokenService`**（`@nestjs/jwt` 的 `JwtService.verify`）。客户端在 `io(url, { auth: { token } })` 里带上 token，服务端从 `client.handshake.auth.token` 取——这是 socket.io v4 的标准姿势，老教程里的 `handshake.query.token` 是 v2 的写法。
- **用户信息挂到 `client.data`**，后续每个事件 handler 直接 `client.data.user` 取，不用重复验签。相当于 HTTP 请求对象上的 `req.user`。

真实的连接失败路径长这样（客户端监听的是 `authError` 事件而不是连接失败）：

```
{"ts":"...","level":"warn","ctx":"ChatGateway","msg":"连接 d3ovdLoYaMs3DSboAAAA 鉴权失败，踢下线"}
```

## 在线状态：多端在线的「双向映射」

一个用户开两个标签页就有两条连接——**在线的单位是连接，状态的单位是人**。PresenceService 用两个 Map 维护双向关系：

```ts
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

    isOnline(userId: number): boolean {
        return this.sockets.has(userId)
    }

    /** 指定用户的全部活跃 socketId（私信定向投递用） */
    socketIdsOf(userId: number): string[] {
        return [...(this.sockets.get(userId) ?? [])]
    }

    onlineCount(): number
    onlineUserIds(): number[]
}
```

设计决策：

| 决策 | 理由 |
| --- | --- |
| **双 Map 而非单 Map** | 断开时只有 socketId（`handleDisconnect` 的入参），反查 userId 必须有 `owners` 这条腿 |
| **`remove` 返回 userId 或 null** | 鉴权失败被踢的连接从没进过 presence，断开时 `remove` 返回 null，钩子里据此跳过广播 |
| **内存 Map 而非 Redis** | 单实例下 socket 本来就活着本进程里，内存即真相。多实例部署时要换成 Redis（`socket.id` + 机器标识），这是第 6 篇微服务拆分时会再触碰的话题 |
| **独立模块无依赖** | 消费者（队列/定时任务）注入它不会引入网关依赖，模块图保持无环 |

`handleDisconnect` 与上线路径严格对称：

```ts
async handleDisconnect(client: Socket): Promise<void> {
    const userId = this.presence.remove(client.id)
    if (userId === null) return // 鉴权失败被踢的连接，不在 presence 里
    this.notification.emitAll('presence:offline', { userId, onlineCount: this.presence.onlineCount() })
    this.logger.log(`用户 ${userId} 离线`)
}
```

## 事件处理：进房、发消息、私信

网关里用 `@SubscribeMessage('事件名')` 声明事件处理器，`class-validator` DTO 照常生效——**WS 事件同样应该校验**，不可信的客户端和 HTTP 一样多：

```ts
class JoinRoomDto {
    @IsString()
    @MaxLength(32)
    room: string
}

class ChatMessageDto {
    @IsString()
    @MaxLength(64)
    room: string

    @IsString()
    @MaxLength(500)
    content: string
}
```

进房是三件事的组装：socket.io 的房间分组、Redis 成员集合（源数据，第 4 篇的缓存就建立在它上面）、房间广播：

```ts
@SubscribeMessage('join')
async handleJoin(@ConnectedSocket() client: Socket, @MessageBody() dto: JoinRoomDto) {
    const roomId = dto.room
    client.join(`room:${roomId}`)
    await this.rooms.addMember(roomId, client.data.user.id)
    this.notification.emitRoom(`room:${roomId}`, 'user:joined', {
        userId: client.data.user.id,
        name: client.data.user.name
    })
    return { event: 'joined', data: { room: roomId } }
}
```

两个细节：

- **返回值即 ack**。handler 返回的对象会作为该事件的 ack 回调参数发给客户端（客户端 `emit('join', dto, ack => ...)` 收到 `{ event: 'joined', ... }`）。这不是可有可无的糖——客户端需要「我进房成功了吗」的确定性回答。
- 房间名统一加 `room:` 前缀，和 socket.io 默认的 per-socket 房间（每个连接自动加入以自己 id 命名的房间）划清界限。

发消息在 01 版只做同步广播（第 3 篇会在此接入队列、第 5 篇接入限流——演进点是这两篇的主线）：

```ts
@SubscribeMessage('message')
async handleMessage(@ConnectedSocket() client: Socket, @MessageBody() dto: ChatMessageDto) {
    const msg: ChatMessage = {
        roomId: dto.room,
        from: client.data.user.id,
        fromName: client.data.user.name,
        content: dto.content,
        ts: Date.now()
    }
    this.notification.emitRoom(`room:${dto.room}`, 'message', { ...msg, id: 'pending' })
    await this.messageQueue.enqueuePersist(msg) // 异步链路，失败不影响广播
    return { event: 'sent', data: { room: dto.room } }
}
```

私信走「按用户找连接」的定向投递——把目标用户的**全部**活跃 socket 都推一遍（多端在线的人每个端都能收到）：

```ts
@SubscribeMessage('private')
handlePrivate(@ConnectedSocket() client: Socket, @MessageBody() payload: { to: number; content: string }) {
    for (const socketId of this.presence.socketIdsOf(payload.to)) {
        this.server.to(socketId).emit('private', {
            from: client.data.user.id,
            fromName: client.data.user.name,
            content: payload.content
        })
    }
    return { event: 'sent', data: { to: payload.to } }
}
```

`server.to(socketId)` 能定向到单个连接，是因为 socket.io 会给每个连接自动加入「以自己 id 命名」的房间。

## NotificationService：HTTP 与 WS 共享一个广播出口

网关是 WS 世界的入口，但广播不能只从网关发——**运营公告、内部系统通知都从 HTTP 来，第 2 篇的定时任务也要广播**。把 server 包成普通 Injectable：

```ts
@Injectable()
export class NotificationService {
    private server: Server | null = null

    /** 由 ChatGateway 的 afterInit() 调用，注入真实 server */
    setServer(server: Server): void {
        this.server = server
    }

    /** 全站广播 */
    emitAll(event: string, data: unknown): void {
        this.server?.emit(event, data)
    }

    /** 房间广播（含发送者自己） */
    emitRoom(room: string, event: string, data: unknown): void {
        this.server?.to(room).emit(event, data)
    }
}

/** HTTP 接口触发 WS 广播：内部系统通知、运营公告都走这里 */
@Controller('notify')
export class NotifyController {
    constructor(private readonly notification: NotificationService) {}

    @Post()
    broadcast(@Body() dto: BroadcastDto) {
        this.notification.emitAll(dto.event, dto.data)
        return { sent: dto.event, scope: 'all' }
    }

    @Post('room')
    broadcastRoom(@Body() dto: RoomBroadcastDto) {
        this.notification.emitRoom(`room:${dto.room}`, dto.event, dto.data)
        return { sent: dto.event, scope: `room:${dto.room}` }
    }
}
```

`server` 由网关在 `afterInit` 里回填，其余代码完全不用感知 socket.io 的存在。`this.server?.emit` 的可选链是防御：应用关闭过程中 server 可能先于依赖方销毁。

顺带把容易混的两个概念钉死：

| 概念 | 层级 | 类比 |
| --- | --- | --- |
| **namespace**（`/chat` 之类） | 端口上的多路复用通道 | 同一端口上的「虚拟服务」 |
| **room** | namespace 内部的再分组 | 群聊 |

本工程只用默认 namespace + room，绝大多数业务这个组合就够了。

## e2e：真实连接跑通全链路

`e2e/e2e.js 01` 用 socket.io-client 真连服务端，覆盖「坏 token 被踢 → 进房广播 → 消息广播 → 私信 → HTTP 触发广播」：

```
=== 场景 01：WebSocket 网关（鉴权 / 房间广播 / HTTP 触发 / 私信）===
  PASS  坏 token 连接被拒  [token 无效或缺失]
  PASS  两个合法连接上线
  PASS  join 房间广播给同房间成员  [{"userId":1,"name":"alice"}]
  PASS  房间内广播收到消息  [大家好]
  PASS  私信定向投递  [这条只发给你]
  PASS  HTTP 接口触发 WS 广播  [由 HTTP 接口触发的广播]

========== e2e 结果：6/6 通过，用时 1.0s ==========
```

写 WS 的 e2e 有一个容易踩的坑：**先注册事件监听，再触发动作**。下面这种写法永远收不到事件：

```ts
const got = await waitEvent(bob, 'message', 2000) // ← 会先等满 2 秒超时
alice.emit('message', { ... })                    // ← 然后才发
```

正确顺序是先拿 promise 再触发：

```ts
const bobGot = waitEvent(bob, 'message', 2000)
alice.emit('message', { room: 'r1', content: '大家好' })
const got = await bobGot
```

配套工程里所有 e2e 都遵守这个顺序。运行方式：`npm start` 起服务（需本机 Redis），再 `node e2e/e2e.js 01`。

## 小结

- `@WebSocketGateway()` + 三个生命周期钩子 = HTTP 之外的第二条请求链路；`@WebSocketServer()` 注入 socket.io 实例。
- **连接时鉴权**把 token 验在握手阶段，用户挂 `client.data`，之后每个 handler 免验签。
- 在线状态用「userId ↔ socketId 双 Map」支撑多端在线；断开钩子里 `remove` 返回 null 的分支别漏。
- 事件 handler 支持校验 DTO 与 ack 返回值——WS 链路和 HTTP 一样不可信客户端。
- 广播出口收敛到 NotificationService，HTTP 控制器、（下一篇的）定时任务与 WS 共用一个发消息的入口。

下一篇：给这个「0 人在线」的空壳装上心跳——定时任务统计在线人数、广播快照、清理无人临时房间。
