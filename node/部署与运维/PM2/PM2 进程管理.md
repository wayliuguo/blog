# PM2 进程管理

## 为什么需要进程管理

`node dist/main.js` 能跑，但那是"前台裸跑"：终端一关进程就死、崩溃没人管、日志无处可查。生产环境需要的是一个"管家"——**PM2**。

本篇所有命令都在配套工程 `collab-server` 上真跑过（`node/NestJS 进阶/code/collab-server`，Windows fork 模式）。

渐进四步：

| 阶段 | 目标 | 你能获得 |
|------|------|---------|
| ① 认清问题 | 裸跑的四个致命问题 | 知道为什么需要 PM2 |
| ② 常用命令 | 启动/查看/日志/重启 | 能把应用管起来 |
| ③ ecosystem 配置 | 声明式配置 + 环境区分 | 配置可版本化、可复用 |
| ④ 部署决策 | fork vs cluster、与 Docker 的分工 | 生产选型能力 |

---

## ① 认清问题：`node dist/main.js` 裸跑的四宗罪

| 问题 | 表现 |
|------|------|
| 终端绑定 | 关闭终端进程即死（Ctrl+C / SSH 断开） |
| 崩溃即停 | 未捕获异常直接退出，无人拉起 |
| 单线程浪费 | 现代 CPU 多核，Node 默认只用一核 |
| 无日志管理 | 输出散落在终端，重启即丢 |

PM2 解决全部四个：**守护进程化、自动重启、集群模式、日志收集**。

---

## ② 常用命令：把应用管起来

```bash
npm install -g pm2

pm2 start dist/main.js --name collab-server   # 启动
pm2 list                                      # 查看所有进程（状态、CPU、内存）
pm2 logs collab-server --lines 100            # 查看最近 100 行日志
pm2 restart collab-server                     # 重启
pm2 reload collab-server                      # 重新加载（零停机，仅 cluster 模式有意义）
pm2 stop collab-server                        # 停止
pm2 delete collab-server                      # 删除进程
pm2 monit                                     # 实时监控面板
pm2 describe collab-server                    # 进程详情
```

守护与开机自启：

```bash
pm2 start dist/main.js --max-memory-restart 500M  # 内存超限自动重启
pm2 save                                # 保存当前进程列表
pm2 startup                             # 生成开机自启脚本
```

> `pm2 startup` + `pm2 save` 组合拳：系统重启后 PM2 自动拉起全部应用。

### 实测：崩了有人管

用 `taskkill` 强杀业务进程，模拟线上崩溃。PM2 在 6 秒内拉起了新进程，重启计数 ↺ 从 1 变 2，服务恢复在线：

```
===== 杀死业务进程 taskkill /F /PID 9688 =====
成功: 已终止 PID 为 9688 的进程。

===== 6 秒后 pm2 list（观察 ↺ 重启计数与新 PID） =====
│ id │ name           │ mode │ pid   │ uptime │ ↺ │ status  │ mem     │
│ 0  │ collab-server  │ fork │ 28848 │ 8s     │ 2 │ online  │ 128.2mb │

===== 自动拉起后服务状态 =====
HTTP 3100: OPEN（PM2 已拉起新进程）
```

这就是"崩溃即停"的解药：**业务进程死了，PM2 还活着，它负责拉起**。

### 实测：日志有人收

`pm2 logs` 会捕获进程全部 stdout/stderr，并打上时间戳前缀：

```
===== pm2 logs --nostream =====
0|collab-s | 2026-11-29T10:13:48: {"ts":"2026-11-29T02:13:48.888Z","level":"info","ctx":"RouterExplorer","msg":"Mapped {/queue/stats, GET} route"}
0|collab-s | 2026-11-29T10:13:48: {"ts":"2026-11-29T02:13:48.907Z","level":"info","ctx":"Bootstrap","msg":"HTTP=3100 / TCP microservice=3201 已就绪"}
0|collab-s | 2026-11-29T10:13:53: {"ts":"2026-11-29T02:13:53.913Z","level":"info","ctx":"StatsTask","msg":"统计广播完成：在线 0 人 / 30 个房间"}
```

应用输出的是结构化 JSON（见[协作平台 08 日志体系](../../NestJS%20进阶/协作平台%2008%20日志体系)），PM2 只负责捕获与落盘——**应用管格式，PM2 管收集**。

---

## ③ ecosystem.config.js：把配置写进代码

命令行参数每次都要敲，且无法版本化。生产项目用 `ecosystem.config.js` 声明式配置。配套工程 `collab-server/ecosystem.config.js`（完整文件）：

```javascript
module.exports = {
    apps: [
        {
            name: 'collab-server',
            script: './dist/main.js',       // 编译产物入口（先 npm run build）
            autorestart: true,              // 崩溃自动拉起
            exec_mode: 'fork',              // Windows/Docker 用 fork；裸机 Linux 多核可换 cluster
            instances: 1,
            watch: false,
            max_memory_restart: '512M',     // 内存超限自动重启（演示用小阈值）
            env: {
                NODE_ENV: 'development',
                PORT: 3100
            },
            env_production: {
                NODE_ENV: 'production',
                PORT: 3100
            },
            out_file: './logs/pm2-out.log',
            error_file: './logs/pm2-error.log',
            merge_logs: true,
            time: true                      // 日志行首加时间戳
        }
    ]
}
```

启动：

```bash
pm2 start ecosystem.config.js                    # 按 env 段
pm2 start ecosystem.config.js --env production   # 按 env_production 段
```

字段速查：

| 字段 | 作用 |
|------|--------|
| `autorestart` | 进程崩溃自动重启（② 里的 ↺ 计数就是它干的） |
| `max_memory_restart` | 内存超限自动重启（防内存泄漏拖垮机器） |
| `exec_mode` / `instances` | 进程模式与数量（见 ④） |
| `env` / `env_production` | 注入环境变量，`--env production` 切换 |
| `out_file` / `error_file` | stdout/stderr 落盘位置 |
| `time` | 日志行首加时间戳 |

---

## ④ 部署决策：fork vs cluster，以及和 Docker 的分工

### 4.1 两种执行模式

| 模式 | 说明 | 适用场景 |
|------|------|----------|
| **fork** | 单进程，父子进程模式 | Windows、Docker 容器、不需要负载均衡 |
| **cluster** | 多进程，Node 原生 cluster + 轮询负载均衡 | Linux/macOS 裸机部署、无容器编排平台 |

裸机多核部署（cluster 模式）：

```javascript
// 裸机 cluster 配置（Linux 上）
{
  name: 'collab-server',
  script: 'dist/main.js',
  exec_mode: 'cluster',  // 集群模式
  instances: 'max',      // 进程数 = CPU 核数
}
```

> 本篇实测用的 fork 模式：Windows 上 cluster 行为异常，且单实例足够演示。

### 4.2 关键决策：Docker 里用 fork 而不是 cluster

这是最容易踩的坑。**容器内明确用 fork 单实例**，为什么？

```
Docker 容器（fork 单进程）
   │
   ├─ 水平扩展交给编排平台（Docker Compose 多副本 / K8s）
   ├─ 容器内不做 cluster（避免一层容器内再开 N 个进程）
   └─ PM2 保留 fork 模式用于：日志管理、进程监控、内存限制重启
```

| 场景 | 用哪种 | 为什么 |
|------|--------|--------|
| Docker 容器内 | **fork** | 水平扩展由编排平台负责；容器内再 cluster 反而造成资源浪费和信号混乱 |
| Linux 裸机 | **cluster** | 没有编排平台，需要 PM2 自己利用多核 |
| Windows / 单机小项目 | **fork** | cluster 在 Windows 上行为异常，单实例足够 |

> 这也回答了 ② 里的坑：**`pm2 reload` 只对 cluster 模式有意义**（逐个重启 worker 实现零停机），fork 模式下没有 reload 的必要。

### 4.3 三层部署架构的演进

```
裸机部署（传统）：  用户 → Nginx(80/443) → PM2 cluster（多个 worker）→ DB
Docker 部署（现代）：用户 → Nginx → Docker 容器（PM2 fork 单进程）× N 副本 → DB
K8s 部署（云原生）：用户 → Ingress → Pod（容器内 fork）→ DB
```

> 演进主线：**裸机自己管进程 → 容器编排管副本 → 平台管一切**。PM2 的角色从"负载均衡器"逐步退化为"容器内的进程管家"。

---

## 与日志体系的衔接

PM2 会捕获应用的控制台输出（stdout），这就是"控制台 → PM2 捕获 → docker logs"这条链路：

```bash
pm2 logs collab-server --lines 100 --nostream   # 查看 PM2 捕获的进程输出
pm2 flush                                       # 清除 PM2 日志缓存
```

> 注意：PM2 日志是内存缓冲、不持久化，容器重启后丢失。**要查历史日志请看文件日志**（`logs/pm2-out.log` + 应用自己的结构化日志，见[日志体系](../日志体系)）。
