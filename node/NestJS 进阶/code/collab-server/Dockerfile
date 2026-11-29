# 多阶段构建 —— 配套文章：部署与运维/Docker/Docker 容器化
# 构建本工程（Redis 地址通过环境变量注入，见 docker-compose.yml）：
#   docker build -t collab-server:prod .
#   docker run -d -p 3100:3100 -e REDIS_HOST=host.docker.internal collab-server:prod

# ---------- 阶段 1：deps 固定版本基础镜像 ----------
# 固定到具体小版本，保证"今天构建"和"半年后构建"结果一致（可复现构建）
FROM node:20.16.0-alpine AS deps

ARG TZ=Asia/Shanghai
# 时区：日志时间戳、定时任务 cron 都依赖它
RUN apk add --no-cache tzdata wget \
    && cp /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo "$TZ" > /etc/timezone

WORKDIR /app

# ---------- 阶段 2：build 装全量依赖 + 编译 ----------
FROM deps AS build
# 只复制依赖描述文件 → 依赖没变时这层缓存命中，跳过 npm install
COPY package.json package-lock.json ./
RUN npm install
# 再复制源码（源码变动只让下面两步失效）
COPY . .
RUN npx tsc

# ---------- 阶段 3：prod-deps 只装生产依赖 ----------
FROM deps AS prod-deps
COPY package.json package-lock.json ./
RUN npm install --omit=dev && npm cache clean --force

# ---------- 阶段 4：runtime 只带运行必需物 ----------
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
