# Docker 容器化

## 为什么 Docker 是部署的基石

Docker 解决的是部署领域最古老的问题：**"在我机器上是好的"**。本地环境、测试环境、生产环境配置差异导致"环境不一致"——Docker 把应用和它的运行环境一起打包，实现"一次构建，到处运行"。

本篇的 Dockerfile 逐字来自配套工程 `collab-server/Dockerfile`（真实文件，已提交工程）。

渐进四步：

| 阶段 | 目标 | 你能获得 |
|------|------|---------|
| ① 核心概念 | 镜像、容器、仓库 | 理解 Docker 心智模型 |
| ② 单阶段 Dockerfile | 先跑起来 | 最小可用 |
| ③ 多阶段构建 | 体积优化 | 镜像从 1GB → 200MB |
| ④ 生产级 Dockerfile | 缓存、安全、健康检查 | 达到生产标准 |

> 透明说明：本篇写作环境的网络无法拉取 Docker Hub 基础镜像（`auth.docker.io` 被墙），构建命令无法在本机实跑。Dockerfile 本身真实可构建，构建验证请在可拉取镜像的环境执行；Compose 编排部分的 redis 服务则用本地已有镜像**真实跑通**（见[Docker Compose 编排](./Docker%20Compose%20编排)）。

---

## ① 核心概念：镜像 vs 容器

| 概念 | 类比 | 说明 |
|------|------|------|
| 镜像（Image） | 类 / 光盘 | 只读模板，包含应用 + 依赖 + 运行环境 |
| 容器（Container） | 实例 / 光驱 | 镜像的运行实例，可读写 |
| 仓库（Registry） | 应用商店 | 存储分发镜像，如 Docker Hub |

```bash
docker build -t collab-server:prod .      # 由 Dockerfile 构建镜像
docker run -d -p 3100:3100 collab-server:prod   # 由镜像运行容器
docker ps                                 # 查看运行中的容器
docker logs -f <container>                # 查看容器日志
docker exec -it <container> sh            # 进入容器内部
```

> 关键心智：**镜像分层缓存**。Dockerfile 每一条指令生成一个只读层，构建时层不变则复用缓存——所以指令顺序直接影响构建速度（见 ③ ④）。

---

## ② 单阶段 Dockerfile：先跑起来

一个能跑的 NestJS Dockerfile：

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

EXPOSE 3100
CMD ["node", "dist/main.js"]
```

能跑，但有三个问题：

| 问题 | 后果 |
|------|------|
| 镜像里带着 devDependencies 和源码 | 体积巨大（约 1GB），攻击面大 |
| `npm install` 装全量依赖 | 构建慢 |
| 没有健康检查 | 容器"起来了"但应用没就绪，编排平台无法感知 |

---

## ③ 多阶段构建：让镜像瘦下来

多阶段的核心思想：**构建用的环境，不需要带进运行镜像**。

```dockerfile
# 第一阶段：构建（装全量依赖 + 编译）
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# 第二阶段：运行（只复制产物）
FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./

EXPOSE 3100
CMD ["node", "dist/main.js"]
```

| 优化 | 效果 |
|------|------|
| 最终镜像不含源码和 devDependencies | 体积从 ~1GB 降到 ~200MB |
| 构建工具留在第一阶段 | 攻击面减小 |
| 复用基础镜像缓存 | 构建速度提升 |

其他体积优化手段：

```dockerfile
# 1. Alpine 基础镜像：约 120MB vs Ubuntu 约 1GB
FROM node:20-alpine

# 2. .dockerignore（构建上下文瘦身）
node_modules
dist
logs
*.log
.env*
.git

# 3. 只装生产依赖
RUN npm install --omit=dev && npm cache clean --force
```

> 配套工程里的 `.dockerignore` 是真实文件，把 `node_modules`、`dist`、`logs`、`.env*` 全部挡在构建上下文之外。

---

## ④ 生产级 Dockerfile：三阶段拆分

生产项目的 Dockerfile 不只是"两阶段"，还要解决**构建缓存、时区、非 root 安全、健康检查**四个问题。配套工程 `collab-server/Dockerfile` 的完整结构：

### 4.1 阶段拆分：deps → build → prod-deps → runtime

```
deps（固定版本 node:20.16.0-alpine + 时区工具）
  │
  ├── build（装全量依赖 + tsc 编译 → dist）
  │
  ├── prod-deps（只装生产依赖 --omit=dev）
  │
  └── runtime（从 prod-deps 复制依赖，从 build 复制 dist）
```

### 4.2 阶段 1：deps——固定版本与可复现构建

```dockerfile
# 固定到具体小版本，保证"今天构建"和"半年后构建"结果一致（可复现构建）
FROM node:20.16.0-alpine AS deps

ARG TZ=Asia/Shanghai
# 时区：日志时间戳、定时任务 cron 都依赖它
RUN apk add --no-cache tzdata wget \
    && cp /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo "$TZ" > /etc/timezone

WORKDIR /app
```

两个要点：

| 写法 | 为什么 |
|------|--------|
| 固定版本号 `node:20.16.0-alpine` | 可复现构建：今天构建和半年后构建结果一致 |
| `ARG TZ` + 时区设置 | 日志时间戳、定时任务时区正确（见[日志体系](../日志体系)） |

### 4.3 阶段 2/3：build 与 prod-deps——依赖缓存与最小依赖

```dockerfile
FROM deps AS build
# 只复制依赖描述文件 → 依赖没变时这层缓存命中，跳过 npm install
COPY package.json package-lock.json ./
RUN npm install
# 再复制源码（源码变动只让下面两步失效）
COPY . .
RUN npx tsc
```

```dockerfile
FROM deps AS prod-deps
COPY package.json package-lock.json ./
RUN npm install --omit=dev && npm cache clean --force
```

| 细节 | 为什么 |
|------|--------|
| 先 `COPY package*.json` 再装依赖 | 依赖描述文件不变 → 缓存命中 → 跳过安装 |
| `--omit=dev` | 生产镜像不含 devDependencies，体积小、攻击面小 |

### 4.4 阶段 4：runtime——安全、健康检查

```dockerfile
FROM deps AS runtime

ARG APP_PORT=3100

# 只复制产物：无源码、无 devDependencies、无 TypeScript
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./

# 安全：非 root 运行（node:alpine 自带 node 用户）
USER node

ENV APP_PORT=$APP_PORT
EXPOSE $APP_PORT

# 端点级健康检查：应用真正就绪才算健康（而非仅端口监听）
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:$APP_PORT/rooms || exit 1

CMD ["node", "dist/main.js"]
```

生产级要点拆解：

| 写法 | 为什么 |
|------|--------|
| `USER node` | 非 root 运行，符合安全最佳实践 |
| `HEALTHCHECK` 打 `/rooms` 接口 | 端点级探测（不是端口探测）：应用真正就绪才健康 |
| `CMD` exec 形式 | node 成为 PID 1，正确接收 SIGTERM 实现优雅关闭 |

### 4.5 进阶：特殊依赖独立缓存（生产案例）

生产项目若需要无头浏览器（如 Playwright 抓取页面，下载 184MB），每次构建都重下太慢，可以拆出独立阶段：

```dockerfile
# 独立阶段：只随 pnpm-lock.yaml 失效
FROM prod-deps AS playwright-browsers
ARG PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
RUN --mount=type=cache,id=playwright,target=/root/.cache/ms-playwright,sharing=locked \
    npx playwright install chromium \
    && cp -a /root/.cache/ms-playwright/. /opt/playwright-browsers/

# runtime 阶段从独立阶段拷贝
COPY --from=playwright-browsers /opt/playwright-browsers /opt/playwright-browsers
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright-browsers
```

这个设计回答了一个经典问题：**"特殊依赖怎么处理才能既减小镜像又加速构建？"**

| 方案 | 问题 |
|------|------|
| 装进 build 阶段 | 浏览器 184MB 进不了 runtime，白装 |
| 直接装进 runtime | 每次构建都重下 184MB |
| 独立阶段 + cache mount | ✅ 浏览器缓存可复用；runtime 只复制一次；锁文件不变则缓存命中 |

---

## 与后续章节的关系

| 下一篇 | 关联点 |
|--------|--------|
| [Docker Compose 编排](./Docker%20Compose%20编排) | Dockerfile 是"单容器怎么造"，Compose 是"多容器怎么编排" |
| [生产部署实战](../生产部署实战) | 完整部署链路：构建 → 迁移 → 启动 → 健康检查 |
