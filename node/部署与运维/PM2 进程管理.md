# PM2 进程管理

## 进程管理解决什么问题

`node dist/main.js` 能跑，但那是前台裸跑：终端一关进程就死、崩溃没人拉起、日志散落在屏幕上看不到历史。生产环境需要一个常驻的"进程管家"，PM2 就是干这个的——**守护进程、崩溃自启、日志收集、资源限制**四件事。

对前端来说，只要记住一条链路：本地 `pnpm start:dev` 那条命令，上线后换成 `pm2 start ecosystem.config.js`，进程就从"跟着你的终端走"变成"跟着服务器走"。

## 裸跑会遇到什么

| 问题 | 表现 | PM2 的解法 |
| --- | --- | --- |
| 终端绑定 | 关闭终端 / SSH 断开，进程即死 | 以守护进程方式常驻后台 |
| 崩溃即停 | 未捕获异常直接退出，没人拉起 | `autorestart` 自动重启 |
| 无内存上限 | 内存泄漏拖垮整台机器 | `max_memory_restart` 超限重启 |
| 日志无处查 | 输出在终端，关掉就没了 | 捕获 stdout/stderr 并落盘 |

## 从启动到常用命令

先全局安装，再启动一个编译好的入口文件：

```bash
pnpm add -g pm2

pm2 start dist/main.js --name nest-api   # 启动并命名
pm2 list                                 # 查看进程（状态、CPU、内存、重启次数）
pm2 logs nest-api --lines 100            # 查看最近 100 行日志
pm2 restart nest-api                     # 重启
pm2 reload ecosystem.config.js           # 零停机重载（仅 cluster 模式有效）
pm2 stop nest-api                        # 停止
pm2 delete nest-api                      # 从 PM2 列表移除
pm2 monit                                # 实时资源监控面板
```

`start` 之后立刻 `pm2 list`，能看到进程处于 `online` 且已被纳入托管：

```
[PM2][WARN] Applications nest-api not running, starting...
[PM2] App [nest-api] launched (1 instances)
┌────┬─────────────┬─────────┬─────────┬────────┬──────┬─────────┬─────────┐
│ id │ name        │ mode    │ pid     │ uptime │ ↺    │ status  │ mem     │
├────┼─────────────┼─────────┼─────────┼────────┼──────┼─────────┼─────────┤
│ 0  │ nest-api    │ fork    │ 21472   │ 1s     │ 0    │ online  │ 60.7mb  │
└────┴─────────────┴─────────┴─────────┴────────┴──────┴─────────┴─────────┘
```

那张表里最该看的是 `↺`（重启次数）和 `status`：进程反复重启时 `↺` 会一路涨，`status` 变成 `errored`，这是排查线上故障的第一个信号。

## ecosystem.config.js 逐字段

命令行参数每次都要敲，也没法跟着代码走版本管理。生产项目把配置写进 `ecosystem.config.js`：

> 摘自 `./code/PM2 进程管理/ecosystem.config.js`

```javascript
module.exports = {
  apps: [
    {
      name: 'nest-api',
      script: './dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        APP_PORT: process.env.APP_PORT || 3000,
      },
    },
  ],
};
```

字段逐个说：

| 字段 | 作用 |
| --- | --- |
| `name` | 进程名，`pm2 logs nest-api` 里的就是它 |
| `script` | 入口文件，必须先构建出 `dist/main.js` |
| `instances` | 进程数，fork 模式下写 1 |
| `exec_mode` | `fork` 单进程 / `cluster` 多进程 |
| `autorestart` | 崩溃后自动拉起 |
| `watch` | 是否监听文件变化重启，生产必须 `false` |
| `max_memory_restart` | 内存超阈值自动重启，防泄漏拖垮机器 |
| `env` | 注入环境变量，应用里用 `process.env.APP_PORT` 读取 |

启动方式：

```bash
pm2 start ecosystem.config.js
```

## fork 还是 cluster

| 模式 | 说明 | 适用场景 |
| --- | --- | --- |
| `fork` | 单进程 | Docker 容器、Windows、单机小项目 |
| `cluster` | 多进程 + Node 原生负载均衡 | Linux 裸机、没有容器编排平台时利用多核 |

最容易踩的坑是**在 Docker 容器里开 cluster**：水平扩展本该由 Compose / K8s 负责，容器内部再起 N 个进程只会造成资源浪费和信号转发混乱。所以容器里统一用 fork 单实例，PM2 留着只做日志、监控和内存限制。

顺带回答前面那句"零停机重载"：`pm2 reload` 是 cluster 模式下逐个重启 worker 实现的，fork 模式下没有多个 worker，重载和重启效果一样。

## 落到 NestJS 项目

配套代码是用 nest-cli 生成、pnpm 管理依赖的最小 NestJS 项目，只有一个 `/api/health` 接口。把 `ecosystem.config.js` 放在项目根目录，按"装依赖 → 构建 → 托管 → 验证"走一遍：

```bash
cd ./code/PM2 进程管理
pnpm install
pnpm run build                    # nest build，产出 dist/main.js
pm2 start ecosystem.config.js     # 声明式启动
pm2 list                          # 确认 online
curl http://localhost:3000/api/health
```

`curl` 返回 200 且响应体如下，说明 PM2 托管的进程真的在对外服务，而不是只有个 `online` 的空壳：

```
{"status":"ok","uptime":18}
```

日志也被 PM2 收走了，用 `pm2 logs` 能看到 Nest 的启动过程，`0|nest-api` 是"进程编号 | 进程名"的前缀：

```
0|nest-api | [Nest] 21472  - 2026/12/06 21:43:27     LOG [NestFactory] Starting Nest application...
0|nest-api | [Nest] 21472  - 2026/12/06 21:43:27     LOG [InstanceLoader] AppModule dependencies initialized +11ms
0|nest-api | [Nest] 21472  - 2026/12/06 21:43:27     LOG [RoutesResolver] HealthController {/api/health}: +5ms
0|nest-api | [Nest] 21472  - 2026/12/06 21:43:27     LOG [RouterExplorer] Mapped {/api/health, GET} route +4ms
0|nest-api | [Nest] 21472  - 2026/12/06 21:43:27     LOG [NestApplication] Nest application successfully started +2ms
```

配套代码里的入口与接口就这几行，先建立对应关系再看上面的日志：

> 摘自 `./code/PM2 进程管理/src/main.ts`

```typescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  const port = Number(process.env.APP_PORT ?? 3000);
  await app.listen(port);
}
bootstrap();
```

> 摘自 `./code/PM2 进程管理/src/health/health.controller.ts`

```typescript
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok', uptime: Math.floor(process.uptime()) };
  }
}
```

`setGlobalPrefix('api')` 加上 `@Controller('health')`，拼出 `/api/health`；`process.env.APP_PORT` 正好读 `ecosystem.config.js` 里 `env` 注入的值——这就是配置与代码对上的地方。

> PM2 日志默认写在 `~/.pm2/logs/`，不做持久化清理的话会一直增长；要长期留存得配日志轮转，或者直接让应用自己写文件日志。
