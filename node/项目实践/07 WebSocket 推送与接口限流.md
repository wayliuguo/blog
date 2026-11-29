# 项目实践 07 · WebSocket 推送与接口限流

> 代码逐字来自 `code/visitor-gate/src/modules/ws/gate.gateway.ts` 与 `appointment.controller.ts`。本篇解决两件事：门卫端怎么秒级看到「新的待核销记录」（WebSocket + 房间），预约接口怎么防刷（@nestjs/throttler）。

## 推送什么、推给谁：房间设计

业务上有三类实时消费者，对应三个房间策略：

| 事件 | 房间 | 消费者 |
|------|------|--------|
| appointment:new（员工提交） | `admins` | 行政管理员刷新待审批列表 |
| approval:result（审批结果） | `user:{hostId}` + `appointment:{id}` | 接待员工 |
| checkin:refresh（核销完成） | `guards` | 所有门卫刷新待核销列表 |
| visitor:arrived（访客到场） | `user:{hostId}` | 接待员工 |
| appointment:expired（到期失效） | `user:{hostId}` + `guards` | 员工与门卫 |

房间按**身份**分（admins/guards）而不是按部门分——门禁系统数据量小，门卫看全部门待核销列表反而符合业务（任何门岗都能核销任何访客）。数据量大时再切分成 `guards:{dept}`。

## 网关：握手鉴权 + 事件订阅

```ts
// src/modules/ws/gate.gateway.ts
import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { OnEvent } from '@nestjs/event-emitter';
import { Server, Socket } from 'socket.io';

/**
 * 门禁实时推送网关（socket.io）：
 * - 握手时验 JWT，按身份进房间：user:{id}（员工/行政收审批结果）、guards（门卫收核销刷新）
 * - service 层通过 EventEmitter2 发事件，网关订阅后按房间推送
 * - 事件注册顺序是 socket.io e2e 的第一坑：先注册监听，再触发服务端动作
 */
@WebSocketGateway({ namespace: '/ws', cors: { origin: true } })
export class GateGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(GateGateway.name);
  private online = 0;

  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwt: JwtService) {}

  handleConnection(client: Socket) {
    // 握手鉴权：优先 auth.token，兼容 ?token= 查询串
    const token = (client.handshake.auth?.token ?? client.handshake.query?.token) as string;
    try {
      const payload = this.jwt.verify(token);
      client.data.user = payload;
      client.join(`user:${payload.sub}`);
      if (payload.role === 'guard') client.join('guards');
      if (payload.role === 'admin') client.join('admins');
      this.online++;
      this.logger.log(`WS 连接: user=${payload.sub} role=${payload.role} 在线=${this.online}`);
    } catch {
      client.emit('error', 'unauthorized');
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.online = Math.max(0, this.online - 1);
    this.logger.log(`WS 断开: 在线=${this.online}`);
  }

  /** 员工订阅预约状态变化 */
  @SubscribeMessage('subscribe-appointment')
  onSubscribe(client: Socket, data: { appointmentId: number }) {
    client.join(`appointment:${data.appointmentId}`);
    return { subscribed: data.appointmentId };
  }

  // ---------- service 层发来的进程内事件 → 按房间推送 ----------

  /** 员工提交预约 → 行政管理员端实时刷新待审批列表 */
  @OnEvent('appointment.submitted')
  onSubmitted(payload: { appointmentId: number; departmentId: number }) {
    this.server.to('admins').emit('appointment:new', payload);
  }

  /** 审批结果 → 接待员工 + 该预约的订阅者 */
  @OnEvent('appointment.reviewed')
  onReviewed(payload: {
    appointmentId: number;
    action: string;
    hostId: number;
    departmentId: number;
  }) {
    this.server
      .to(`user:${payload.hostId}`)
      .to(`appointment:${payload.appointmentId}`)
      .emit('approval:result', payload);
  }

  /** 核销完成 → 门卫房间刷新待核销列表 + 员工房间通知 */
  @OnEvent('checkin.done')
  onCheckin(payload: { appointmentId: number; appointment: any }) {
    this.server.to('guards').emit('checkin:refresh', {
      appointmentId: payload.appointmentId,
      status: payload.appointment.status,
    });
    this.server
      .to(`user:${payload.appointment.hostId}`)
      .emit('visitor:arrived', { appointmentId: payload.appointmentId });
  }

  /** 定时任务把预约置为失效 → 各端刷新 */
  @OnEvent('appointment.expired')
  onExpired(payload: { appointmentId: number; hostId: number }) {
    this.server
      .to(`user:${payload.hostId}`)
      .to('guards')
      .emit('appointment:expired', payload);
  }
}
```

三个设计决策：

1. **握手即验 JWT**：`handleConnection` 里 `jwt.verify`，失败直接 `disconnect(true)`——不把未认证连接放进任何房间。HTTP 与 WS 的鉴权策略一致，只是令牌来源从 header 变成 `handshake.auth.token`
2. **Service 与网关解耦靠 EventEmitter2**：03/04/05 篇的 Service 只管 `events.emit(...)`，完全不知道 WS 的存在。把 `GateGateway` 删掉，所有业务照常工作，只是没有实时推送——**推送是展示层关注点，不该长在业务里**
3. **在线计数只是可观测性**：`online` 让运维能看到连接规模，真实项目还应该暴露成指标（08 篇收尾提了监控）

WS 模块的装配（JwtService 从 AuthModule 导出）：

```ts
// src/modules/ws/ws.module.ts
import { Module } from '@nestjs/common';
import { GateGateway } from './gate.gateway';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [GateGateway],
})
export class WsModule {}
```

## 限流：全局兜底 + 接口加严

```ts
// src/app.module.ts（节选）
@Module({
  imports: [
    // 全局限流：每 IP 每分钟 100 次（接口级防刷在预约提交上单独加 @Throttle）
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})

// src/modules/appointment/appointment.controller.ts（节选）
@Post()
@Roles('employee', 'admin')
@Throttle({ default: { limit: 4, ttl: 60000 } })
create(@AuthUser() user: AuthUserPayload, @Body() dto: CreateAppointmentDto) {
  return this.service.create(user, dto);
}
```

两层限流的分工：

- **全局 100/分钟/IP**：兜住扫描器和恶意脚本，所有接口共享额度
- **预约提交 4/分钟/IP**：预约是最贵的写操作（事务 + 可能建档 + MQ），单独收紧

限流响应是标准 429，e2e 里第 5 次提交被拒：

```text
✓ 24 预约提交第 4 次被限流(429)
```

底层原理与手写版本（固定窗口 / 滑动窗口 / 令牌桶）见《Redis 操作篇》限流一节——throttler 本质就是那一套的框架封装。要注意默认 tracker 是 IP：公司出口 NAT 后整栋楼一个 IP，真实系统应该 `tracker: (req) => req.user?.id ?? req.ip` 按用户维度限。

## 客户端视角：e2e 怎么验证推送

```js
// test/e2e.js（节选）
// ---------- WS 客户端先连（事件注册顺序是 socket.io e2e 第一坑） ----------
const wsEvents = { appointmentNew: [], approvalResult: [], checkinRefresh: [] };
const sEmp = wsConnect(T.emp, {
  'approval:result': (p) => wsEvents.approvalResult.push(p),
  'visitor:arrived': (p) => wsEvents.approvalResult.push({ arrived: true, ...p }),
});
const sAdmin = wsConnect(T.admin, {
  'appointment:new': (p) => wsEvents.appointmentNew.push(p),
});
const sGuard = wsConnect(T.guard, {
  'checkin:refresh': (p) => wsEvents.checkinRefresh.push(p),
});
await sleep(1000); // 等三个连接完成握手与 join room

// 之后才调触发事件的 HTTP 接口
const created = await api('POST', '/appointments', { token: T.emp, body: { ... } });
check('05 提交触发 admins 房间推送 appointment:new',
  wsEvents.appointmentNew.some((p) => p.appointmentId === apptId));
```

两个时序铁律：

1. **先注册监听，再触发动作**：socket.io 是全双工的，服务端 emit 的瞬间客户端若还没挂 handler，消息就永久丢失（不缓存）。e2e 里所有 `socket.on` 必须在对应 HTTP 调用之前
2. **握手是异步的**：`io()` 返回不等于连接就绪，join room 也要等 `connection` 完成——`await sleep(1000)` 等握手，或监听 `connect` 事件

## WS 与 MQ 的分工（再强调一次）

| 通道 | 语义 | 丢失后果 | 本工程的例子 |
|------|------|---------|-------------|
| WebSocket | 「提醒正在看页面的人」 | 用户手动刷新即可恢复 | 待审批列表刷新 |
| MQ（Bull） | 「必须送达的业务通知」 | 业务损失（用户没收到结果） | 审批结果短信 |

同一件事常常两条都要：核销完成后 WS 推给门卫（刷新列表）+ MQ 发给员工（离线也能收到）。**判断标准是「不在线时消息是否仍有价值」**。

---

下一篇：[08 微服务拆分与收尾](./08%20微服务拆分与收尾.md)——通知服务独立进程、TCP 传输、上传与 e2e 收口。
