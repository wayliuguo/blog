# Docker Compose 编排

## 为什么需要 Compose

一个后端应用背后至少有三样东西：**应用、数据库、Redis**。用 `docker run` 一个个启动三个容器要敲几十个参数，且容器间网络、启动顺序、数据持久化全靠人肉管理。

Compose 用一份 YAML 声明"这一组服务长什么样"，一条命令全部拉起。

本篇编排文件逐字来自配套工程 `collab-server/docker-compose.yml`，其中 **redis 部分在本机真实跑通**（服务名互访、重启存活、卷跨容器重建存活三项全验证）；app 部分的镜像构建依赖 Docker Hub，见[Docker 容器化](./Docker%20容器化)篇的网络说明。

渐进四步：

| 阶段 | 目标 | 你能获得 |
|------|------|---------|
| ① 认清痛点 | 理解 docker run 的局限 | 知道为什么需要 Compose |
| ② 基础编排 | app + redis 全栈声明 | 一个文件管全部 |
| ③ 真实实跑 | 服务名 DNS、数据卷持久化 | 三项实证 |
| ④ 生产细节 | 堆栈分离、迁移 Job、网络 | 生产级编排能力 |

---

## ① 认清痛点：docker run 的混乱

```bash
# 要启动两个容器，且要记住它们的网络、端口、数据卷
docker run -d --name redis -v redis_data:/data redis:alpine
docker run -d --name app -p 3100:3100 -e REDIS_HOST=192.168.x.x --link redis collab-server:prod
```

问题：参数记不住、网络手动 link、重启要重新组织命令、无法版本化。

---

## ② 基础编排：一个文件声明全栈

配套工程 `collab-server/docker-compose.yml`（完整文件）：

```yaml
services:
  app:
    build: .
    image: collab-server:prod
    restart: always
    # 只绑定宿主机回环地址：公网请求全部走 Nginx（见 Nginx 反向代理与网关）
    ports:
      - '127.0.0.1:3100:3100'
    environment:
      - NODE_ENV=production
      - PORT=3100
      - REDIS_HOST=redis          # 容器间用服务名互相访问（Compose 自动 DNS）
      - REDIS_PASSWORD=redis123
    depends_on:
      - redis
    networks:
      - collab_net

  redis:
    image: redis:alpine
    container_name: collab-redis
    restart: always
    command: redis-server --requirepass redis123 --appendonly yes --appendfsync everysec
    volumes:
      - redis_data:/data          # 命名卷：容器删除数据仍在
    networks:
      - collab_net

volumes:
  redis_data:

networks:
  collab_net:
    name: collab_net              # 显式命名，多个 compose 文件可共享
```

```bash
docker compose up -d      # 后台启动所有服务
docker compose ps         # 查看状态
docker compose logs -f    # 查看日志
docker compose down       # 停止并删除（数据卷保留）
```

> 容器间用**服务名**（`redis`）互相访问——Compose 自动创建网络并做 DNS 解析，这是和 `docker run` 的本质区别。

---

## ③ 真实实跑：三项实证

### 3.1 一条命令拉起基础设施

```bash
docker compose up -d redis     # 只启动 redis 服务（app 需要构建镜像，见 Docker 篇）
```

真实输出：

```
===== 1. 只启动 redis 服务 =====
Network collab_net  Creating
Network collab_net  Created
Volume collab-server_redis_data  Creating
Volume collab-server_redis_data  Created
Container collab-redis  Creating
Container collab-redis  Created
Container collab-redis  Starting
Container collab-redis  Started

===== 2. docker compose ps =====
NAME           IMAGE          COMMAND                   SERVICE   STATUS         PORTS
collab-redis   redis:alpine   "docker-entrypoint.s…"   redis     Up 6 seconds   6379/tcp
```

### 3.2 服务名 DNS：容器内用服务名互访

redis 镜像自带 redis-cli，在容器内部用**服务名** `redis` 连接自己，证明 DNS 生效：

```
===== 3. 服务名 DNS =====
$ docker exec collab-redis redis-cli -h redis -a redis123 ping
PONG
```

> 应用容器里只要配 `REDIS_HOST=redis`，不需要知道容器 IP——重启换 IP 也不影响。

### 3.3 数据卷持久化：重启存活 + 跨容器重建存活

```
===== 4. 写入数据 =====
$ redis-cli -a redis123 set demo:persistence "compose 卷持久化"
OK

===== 5. 重启容器 → 6. 读回 =====
$ docker compose restart redis
$ redis-cli -a redis123 get demo:persistence
"compose 卷持久化"          ← appendonly yes 持久化生效

===== 7. down（容器删除，卷保留）→ 8. 卷仍在 =====
$ docker compose down
$ docker volume ls
collab-server_redis_data    ← 命名卷独立于容器生命周期

===== 9. 再次 up → 10. 重建容器后数据仍在 =====
"compose 卷持久化"
```

三条结论：

| 验证 | 结论 |
|------|------|
| `restart` 后数据还在 | Redis AOF 持久化把数据写进了卷 |
| `down` 后卷还在 | 命名卷独立于容器生命周期，`down` 只删容器 |
| `up` 重建后数据还在 | 新容器挂载同一个卷，数据无缝续上 |

> 想连卷一起删要显式 `docker compose down -v`——这是防误删的设计。

---

## ④ 生产细节：堆栈分离、迁移 Job、网络

### 4.1 生产堆栈分离：基础设施与应用分开编排

教学示例把 redis 和 app 写在一起。生产项目的做法是**拆成两个 compose 文件**：

| 文件 | 管理什么 | 使用频率 |
|------|---------|---------|
| `docker-compose.infra.prod.yml` | MySQL + Redis（基础设施） | 一次性启动，之后不管 |
| `docker-compose.prod.yml` | migration + 应用 | 日常部署更新 |

为什么拆？

| 原因 | 说明 |
|------|------|
| 生命周期不同 | 数据库几年不动，应用天天更新。绑在一起，每次部署都要确认数据库没被重启 |
| 部署模式可切换 | 数据库可以自建 Docker、可以上云 RDS、可以混合——拆开后只需改 env，不动编排文件 |
| 职责清晰 | "日常操作"文件只管应用，降低误操作数据库的风险 |

### 4.2 迁移 Job：启动顺序由"依赖"控制

生产发布的关键：**先跑数据库迁移，迁移成功后再启动应用**。用两个机制实现：

```yaml
# docker-compose.prod.yml（节选，生产项目模式）
services:
  # 一次性迁移 Job：与业务容器共用同一镜像，仅 entrypoint 不同
  migration:
    image: collab-server:prod
    entrypoint: /usr/local/bin/entrypoint-migration   # 执行 migration 后退出
    restart: 'no'                                     # 一次性任务，不重启
    env_file:
      - .env.production

  collab-server:
    image: collab-server:prod
    restart: always
    ports:
      - '127.0.0.1:3100:3100'           # 只绑定本机，由 Nginx 转发
    volumes:
      - app-logs:/app/logs/             # 日志持久化到命名卷
    depends_on:
      migration:
        condition: service_completed_successfully     # 迁移成功才启动应用
```

关键配置逐个拆：

| 配置 | 作用 |
|------|------|
| `depends_on: condition: service_completed_successfully` | 强依赖：应用等迁移 Job **成功完成**才启动。比默认 `depends_on`（只等容器启动）严格得多 |
| `entrypoint` 覆盖 | 同一镜像、不同入口：一个是迁移任务（跑完退出），一个是业务（常驻） |
| `restart: 'no'` | 一次性 Job 失败就失败，不留死循环重试 |
| `ports: '127.0.0.1:3100:3100'` | 只绑定宿主机回环地址，**不暴露公网**——对外只开 Nginx 一个口 |
| `env_file` | 从 `.env.production` 注入环境变量，密钥不进镜像、不进代码 |

### 4.3 网络与跨宿主机访问

```yaml
networks:
  collab_net:
    name: collab_net   # 显式命名，多个 compose 文件可共享同一网络

extra_hosts:
  - 'host.docker.internal:host-gateway'   # 容器内通过该域名访问宿主机
```

当 MySQL/Redis 是宿主机上的独立 Docker 容器或云服务时，应用容器要访问它们：

```ini
# .env.production
REDIS_HOST=host.docker.internal            # 指向宿主机（自建 Docker 数据库）
# 或
REDIS_HOST=r-xxx.redis.rds.aliyuncs.com    # 指向云 Redis
```

> `host.docker.internal` 是 Docker 提供的"宿主机"别名，配合 `extra_hosts` 的 `host-gateway` 在 Linux 上也可用。

---

## 三种部署场景速查

| 场景 | 做法 |
|------|------|
| 全部 Docker（自建 MySQL + Redis） | 先 `infra.prod.yml` 启动基础设施，再 `prod.yml` 部署应用 |
| 混合（MySQL 上云 + Redis 本地） | infra 文件注释掉 mysql，`.env` 里 DB_HOST 填云地址 |
| 全部云服务 | 跳过 infra 文件，`.env` 里全填云地址，只用 `prod.yml` |

```bash
# 场景一：一次性启动基础设施
docker compose -f docker-compose.infra.prod.yml --env-file .env.production up -d

# 日常部署应用
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
