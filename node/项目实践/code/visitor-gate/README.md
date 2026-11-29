# visitor-gate — 访客预约门禁系统

《Node.js 后端知识体系》「项目实践」配套工程：**一个项目覆盖 NestJS 全家桶**（文章 8 篇逐一展开，代码块逐字来自本工程）。

## 功能全景（对应文章章节）

| 功能 | 模块 | NestJS 知识点 |
|------|------|--------------|
| 登录 + RBAC + 数据权限 | `src/modules/auth` | JWT、@Public、全局 Guard 链（Throttler→Jwt→Roles）、Reflector |
| 访客预约 | `src/modules/appointment` | DTO 校验管道、TypeORM、事务、分页筛选 |
| 审批流（通过/驳回） | `src/modules/appointment/approval.controller.ts` | 状态机、条件更新防并发审批、事件驱动 |
| 临时二维码核销 | `src/modules/checkin` | qrcode、Redis GETDEL 一次性 token、核销事务 |
| 定时任务 | `src/modules/tasks` | @Interval、动态 CronJob（归档）、幂等标记 |
| 消息队列 | `src/modules/tasks/tasks.processor.ts` | Bull（attempts + 指数退避重试） |
| WebSocket 实时推送 | `src/modules/ws/gate.gateway.ts` | socket.io 房间（user/guards/admins）、握手验 JWT、EventEmitter2 |
| 接口限流 | `appointment.controller.ts` @Throttle | @nestjs/throttler 全局 + 接口级 |
| 微服务 | `src/notify-service` | TCP transport、ClientProxy.send、MessagePattern |
| 基建收尾 | `src/main.ts` 等 | 统一响应/异常、Swagger、文件上传（魔术字节校验）、e2e |

## 数据流（一条预约的生命周期）

```
员工提交(pending) ──WS 推 admin──→ 行政审批(approved/rejected) ──MQ 通知──→ 员工/访客
        │                                │
        │ 定时任务：过期失效(expires)      │ 员工取临时二维码(Redis token)
        ↓                                ↓
     归档(archived) ←── 30 天 ── 门卫扫码核销(checked_in) ──MQ+WS──→ 刷新待核销列表
```

## 跑起来

前置：MySQL 8 + Redis 6+（本机可用 Docker mysql-demo 容器 + redis 容器）。

```bash
# 1. 建库 + 种子数据（4 个账号密码均为 123456）
docker cp sql/schema.sql mysql-demo:/tmp/vg.sql
docker exec mysql-demo sh -c "mysql -uroot -proot --default-character-set=utf8mb4 < /tmp/vg.sql"

# 2. 配置 + 安装
cp .env.example .env   # 按实际改 DB_PASSWORD / REDIS_PASSWORD
npm install

# 3. 起两个进程
npm run start:notify:dev   # 通知服务：TCP 28888 + HTTP 观测口 3102
npm run start:dev          # 主应用：HTTP 3100，Swagger 在 /docs

# 4. 全链路验证（24 checks，6 场景）
npm run e2e
```

## 种子账号

| 账号 | 角色 | 部门 |
|------|------|------|
| employee01 | 员工（发起预约） | 技术部 |
| employee02 | 员工（跨部门权限对照） | 行政部 |
| admin01 | 行政管理员（审批） | 行政部 |
| guard01 | 门卫（核销） | - |

## 踩坑记录（文章里都有对应讲解）

- `@JoinColumn({ name: 'host_id' })` 与显式 `@Column({ name: 'host_id' })` 必须同名——写错名会生成第二个列，SELECT 报 Unknown column
- Bull 的队列 provider 要在各消费模块 `BullModule.registerQueue({ name })`，`forRoot` 只管 Redis 连接
- ThrottlerGuard 作为 APP_GUARD 前必须先 `ThrottlerModule.forRoot()`
- `app.get(Logger)` 拿不到内置 Logger——自定义 Logger 才能这样用（见协作平台 08）
- POST 资源创建返回 201（Nest 默认），e2e 断言按 2xx 判断

## 目录结构

```
src/
├── main.ts                     # 主应用入口（Swagger + 全局管道/过滤器/拦截器）
├── app.module.ts               # 装配 + 全局 Guard
├── common/                     # 统一响应/异常/装饰器（@Public @Roles @AuthUser）
├── config/                     # @nestjs/config
├── shared/
│   ├── database/               # TypeORM 连接 + 实体注册
│   ├── redis/                  # ioredis 单例（核销 token）
│   └── queue/                  # Bull forRoot
├── modules/
│   ├── auth/                   # JWT + 双 Guard + @Public
│   ├── user/ department/ visitor/   # 基础档案
│   ├── appointment/            # 预约 CRUD + 审批流（核心）
│   ├── checkin/                # 二维码 + 扫码核销
│   ├── tasks/                  # 定时任务 + Bull 消费者 + 管理端触发
│   ├── ws/                     # WebSocket 网关
│   ├── upload/                 # 访客照片上传
│   └── notify/                 # 通知微服务客户端
└── notify-service/             # 独立进程：TCP 微服务 + 观测口
test/e2e.js                     # 24 checks 全链路验证
sql/schema.sql                  # 建库建表 + 种子数据
```
