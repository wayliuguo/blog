# PM2 进程管理配套代码

一个用 nest-cli 生成、pnpm 管理依赖的最小 NestJS 项目，只有一个 `/api/health` 接口，用来演示 PM2 托管 Node 服务的完整流程。

## 安装与运行

```bash
cd "node/部署与运维/code/PM2 进程管理"
pnpm install
pnpm run build
pnpm dlx pm2 start ecosystem.config.js
pnpm dlx pm2 list
curl http://localhost:3000/api/health
```

停止并清理：`pnpm dlx pm2 delete nest-api`。

## 文件清单

| 文件 | 用途 |
| --- | --- |
| `ecosystem.config.js` | PM2 声明式配置：进程名、入口、`fork` 模式、自动重启、内存阈值 |
| `src/main.ts` | 应用入口，设置 `/api` 前缀，端口读 `APP_PORT` |
| `src/health/health.controller.ts` | 健康检查接口，返回 `status` 与进程 uptime |
| `src/app.module.ts` | 根模块，只注册 `HealthController` |

## 依赖

`@nestjs/common` / `@nestjs/core` / `@nestjs/platform-express` / `reflect-metadata` / `rxjs`，由 nest-cli 生成，锁定在 `pnpm-lock.yaml`。
