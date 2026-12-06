# Docker 配套代码

一个用 nest-cli 生成、pnpm 管理依赖的最小 NestJS 项目，只有一个 `/api/health` 接口，用来演示「构建镜像 → Compose 编排 → 健康检查」的完整流程。

## 安装与运行

```bash
cd "node/部署与运维/code/Docker"
cp .env.example .env
pnpm install
pnpm run build                    # 本地先确认应用能跑

docker compose config --quiet     # 校验编排配置
docker compose up -d --build      # 构建并启动全部服务
docker compose ps
curl http://localhost:3000/api/health
docker compose down               # 清理（不加 -v，保留数据库数据）
```

## 文件清单

| 文件 | 用途 |
| --- | --- |
| `Dockerfile` | 三阶段构建：装依赖 → 编译 → 运行镜像，用 pnpm + corepack |
| `.dockerignore` | 排除 `node_modules`、构建产物与密钥文件 |
| `compose.yaml` | MySQL + Redis + 应用的编排，含健康检查、卷、网络 |
| `.env.example` | `${VAR}` 插值的变量模板，用前复制为 `.env` |
| `src/main.ts` | 应用入口，设置 `/api` 前缀，端口读 `APP_PORT` |
| `src/health/health.controller.ts` | 健康检查接口，返回 `status` 与进程 uptime |
| `src/app.module.ts` | 根模块，只注册 `HealthController` |

## 依赖

`@nestjs/common` / `@nestjs/core` / `@nestjs/platform-express` / `reflect-metadata` / `rxjs`，由 nest-cli 生成，锁定在 `pnpm-lock.yaml`。
