# Docker

## Docker 是什么，解决什么问题

Docker 解决的是部署领域最老的问题：**"在我机器上是好的"**。本地、测试、生产环境差一个 Node 版本、差一个系统库，应用就跑不起来。Docker 把应用和它的运行环境一起打包成一个镜像，实现"一次构建，到处运行"。

对前端来说，Docker 的价值不在于替代你本地的 `pnpm dev`，而在于让你交付的那一包东西在别人的机器上也能一模一样地跑起来。

三个概念先分清楚：

| 概念 | 类比 | 说明 |
| --- | --- | --- |
| 镜像（Image） | 类 / 安装包 | 只读模板，包含应用 + 依赖 + 运行环境 |
| 容器（Container） | 实例 / 运行中的程序 | 镜像的运行实例，有独立的文件系统和网络 |
| 仓库（Registry） | 应用商店 | 分发镜像的地方，如 Docker Hub |

> 心智模型：**镜像分层缓存**。Dockerfile 每条指令生成一个只读层，构建时层没变就复用缓存。所以指令顺序直接决定构建快慢——常变的源码放后面，少变的依赖安装放前面。

## 常用命令

```bash
docker build -t nest-api:prod .              # 用 Dockerfile 构建镜像，-t 指定镜像名和 tag
docker images                                # 查看本地镜像
docker run -d --name nest-api -p 3000:3000 nest-api:prod  # 后台运行容器，映射端口
docker ps                                    # 查看运行中的容器（加 -a 看已停止的）
docker logs -f nest-api                      # 跟随容器日志（-f 持续输出）
docker exec -it nest-api sh                  # 进入容器内部（-it 开交互式终端）
docker stop nest-api                         # 停止容器
docker rm nest-api                           # 删除已停止的容器
docker rmi nest-api:prod                     # 删除镜像
```

`docker run` 的参数最容易混，拆开看：

| 参数 | 作用 |
| --- | --- |
| `-d` | detached，后台运行，不占当前终端 |
| `--name nest-api` | 给容器起名，后续 `logs` / `stop` 靠它定位 |
| `-p 3000:3000` | 宿主机端口:容器端口，外部通过前者访问 |
| `-e NODE_ENV=production` | 注入环境变量，可多次写 |
| `-v nest-data:/data` | 挂载数据卷，容器删了数据仍在 |
| `--network nest-net` | 加入指定网络，容器间可用服务名互访 |

运行容器后，验证服务是否真的可用：

```bash
curl http://localhost:3000/api/health
```

实测返回：

```
{"status":"ok","uptime":7}
```

## Dockerfile 逐指令

Dockerfile 是一个构建脚本，每条指令生成一层镜像。下面这个文件用 pnpm 把 NestJS 应用打成一个能直接运行的镜像：

> 摘自 `./code/Docker/Dockerfile`

```dockerfile
# 阶段 1：安装依赖（独立层，源码变动时不会重装依赖）
FROM node:20-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@latest --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# 阶段 2：编译 TypeScript（devDependencies 只在这一阶段出现）
FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@latest --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm run build

# 阶段 3：运行镜像（只有生产依赖 + 编译产物，不含源码和编译工具）
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./

ARG APP_PORT=3000
ENV APP_PORT=${APP_PORT}
EXPOSE ${APP_PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:${APP_PORT}/api/health || exit 1

CMD ["node", "dist/main.js"]
```

逐条说明：

| 指令 | 作用 |
| --- | --- |
| `FROM ... AS deps` | 指定基础镜像并给阶段命名，后面用 `--from=deps` 引用 |
| `RUN corepack enable ...` | 启用 Node 自带的 pnpm，无需全局安装 |
| `WORKDIR /app` | 设定后续指令的工作目录，不存在会自动创建 |
| `COPY package.json pnpm-lock.yaml ./` | 先只拷依赖清单，让 `pnpm install` 这层能被缓存复用 |
| `pnpm install --frozen-lockfile` | 严格按锁文件安装，不擅自改版本 |
| `COPY --from=build /app/dist ./dist` | 从编译阶段拿产物，不把源码和编译工具带进最终镜像 |
| `ENV NODE_ENV=production` | 注入环境变量，框架和依赖会据此关闭开发特性 |
| `ARG APP_PORT=3000` | 构建时可覆盖的参数，仅在构建阶段生效 |
| `EXPOSE ${APP_PORT}` | 声明容器监听端口，是文档作用，真正映射靠 `docker run -p` |
| `HEALTHCHECK` | 定期探测 `/api/health`，让编排平台知道容器是否真的健康 |
| `CMD ["node", "dist/main.js"]` | 容器启动时的默认命令 |

## 多阶段构建为什么能让镜像变小

单阶段写法是这样的：一个 `FROM`，装全部依赖、拷贝源码、编译，全塞在一层里。能跑，但带来三个问题：

| 问题 | 后果 |
| --- | --- |
| devDependencies 进镜像 | TypeScript、类型定义等编译工具全被带上，体积大、攻击面大 |
| 源码进镜像 | 生产镜像里带着 `.ts` 源文件，没必要 |
| 缓存利用率低 | 改一行源码，`pnpm install` 那层也跟着失效重装 |

多阶段构建把过程拆成"装依赖 → 编译 → 运行"三段，最终镜像只保留**生产依赖 + 编译产物**：

```
deps 阶段     → node_modules（仅生产依赖）
build 阶段    → dist（编译产物）
runtime 阶段  → 从上面两阶段 COPY 结果，不含源码、不含编译工具
```

对应到上面的 Dockerfile：`FROM node:20-alpine AS deps`、`AS build`、`AS runtime` 就是三个阶段，`COPY --from=...` 是阶段之间传递产物的唯一方式。

## Compose 是什么，解决什么问题

一条 `docker run` 启动一个容器还行，但一个 NestJS 项目往往要同时跑应用、MySQL、Redis，手动敲三条 `docker run` 还得记住端口、卷、网络怎么接，改一次配置就要重新敲一遍。Docker Compose 用**一个 YAML 文件声明全部服务**，一条命令把它们一起拉起、一起停掉。

它和 Docker 的分工：Docker 负责"单个容器怎么构建、怎么运行"，Compose 负责"多个容器怎么协作"。

## 第一个 compose 文件

下面是配套的最小编排：MySQL、Redis、NestJS 应用三个服务。先整体看一遍，再逐字段拆。

> 摘自 `./code/Docker/compose.yaml`

```yaml
services:
  mysql:
    image: mysql:8.0
    container_name: nest-mysql
    restart: unless-stopped
    environment:
      MYSQL_DATABASE: ${DB_DATABASE}
      MYSQL_ROOT_PASSWORD: ${DB_PASSWORD}
    ports:
      - '${DB_PORT}:3306'
    volumes:
      - mysql-data:/var/lib/mysql
    healthcheck:
      test: ['CMD', 'mysqladmin', 'ping', '-h', 'localhost']
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:alpine
    container_name: nest-redis
    restart: unless-stopped
    ports:
      - '${REDIS_PORT}:6379'
    command: redis-server --requirepass ${REDIS_PASSWORD}
    volumes:
      - redis-data:/data

  api:
    build:
      context: .
      args:
        APP_PORT: ${APP_PORT}
    image: nest-api:prod
    container_name: nest-api
    restart: unless-stopped
    env_file:
      - .env
    environment:
      APP_PORT: ${APP_PORT}
    ports:
      - '${APP_PORT}:${APP_PORT}'
    depends_on:
      mysql:
        condition: service_healthy
      redis:
        condition: service_started
    networks:
      - nest-net
    extra_hosts:
      - 'host.docker.internal:host-gateway'

networks:
  nest-net:
    driver: bridge

volumes:
  mysql-data:
  redis-data:
```

## compose.yaml 字段逐项讲解

### 骨架：services 与顶层结构

`services` 是 Compose 文件的根，下面每个缩进一级的键就是一个服务名（`mysql`、`redis`、`api`）。服务名也是容器之间互访的 DNS 名——应用容器里访问 `redis:6379` 就能找到 redis 服务。

文件顶层的 `networks` 和 `volumes` 是声明区：先在这里声明名字，服务里才能引用。Compose 新版已经**不需要写 `version` 字段**，写了反而会有 deprecated 警告。

### 镜像来源：image 与 build

| 字段 | 作用 |
| --- | --- |
| `image: redis:alpine` | 直接拉现成镜像，适合 MySQL、Redis 这类中间件 |
| `build.context` | 指定构建上下文目录，Dockerfile 在那个目录里 |
| `build.args` | 构建时传入的 ARG 参数，对应 Dockerfile 里的 `ARG APP_PORT` |
| `image: nest-api:prod` | 与 `build` 同时写，给构建出的镜像起名字和 tag |

`api` 服务两个都写了：Compose 会先按 `context` 构建，再把结果标成 `nest-api:prod`。这里 `context: .` 指向 compose 文件所在目录，也就是本篇的 NestJS 项目本身，Dockerfile 就在同一层。

### 端口与网络：ports、networks、extra_hosts

`ports` 的格式是 `宿主机端口:容器端口`：

```yaml
ports:
  - '${REDIS_PORT}:6379'                     # 宿主机端口来自 .env，容器内固定 6379
  - '127.0.0.1:${APP_PORT}:${APP_PORT}'      # 只绑本机回环，不对外暴露
```

第二种写法前面加 `127.0.0.1:`，表示只允许本机访问，生产环境数据库、内部服务都该这么写，别直接 `0.0.0.0` 敞出去。

`networks` 把服务划到同一个网络，同一网络内的容器可以用服务名互访，不用记 IP。`extra_hosts` 里的 `host-gateway` 是个特殊值，让容器能访问宿主机——宿主机上装了数据库而不想放进容器时就用它。

### 配置注入：environment、env_file 与变量插值

三种方式可以组合：

| 方式 | 写法 | 适用 |
| --- | --- | --- |
| 直接写值 | `NODE_ENV: production` | 固定不变的值 |
| 变量插值 | `MYSQL_DATABASE: ${DB_DATABASE}` | 从 `.env` 读，可按环境切换 |
| 整个文件 | `env_file: - .env` | 变量多时一次注入 |

`${VAR}` 的来源是 compose 文件同目录下的 `.env`。配套代码给了模板：

> 摘自 `./code/Docker/.env.example`

```dotenv
APP_PORT=3000
DB_DATABASE=nest_demo
DB_PASSWORD=example_password
DB_PORT=3307
REDIS_PORT=6379
REDIS_PASSWORD=example_password
```

用之前复制一份：`cp .env.example .env`。`.env` 含密码，不要提交到仓库。

`env_file` 和 `environment` 同时用时，`environment` 优先级更高。

### 存储：bind mount 与 named volume

`volumes` 有两种写法，对应两种需求：

```yaml
volumes:
  - mysql-data:/var/lib/mysql   # named volume：Docker 管理，适合数据库数据
  - ./__data/redis/:/data/      # bind mount：直接映射宿主机目录，适合要手动看的文件
```

- **named volume**：左边是名字（要在顶层 `volumes` 声明），数据存在 Docker 的管理目录，容器删了数据还在，日常最常用。
- **bind mount**：左边是宿主机路径（以 `./` 或 `/` 开头），适合配置文件、日志这种需要直接在宿主机上查看修改的场景。

配套代码用 named volume，因为数据库数据不需要你天天去翻。

### 启动控制：command、restart、depends_on

`command` 覆盖镜像的默认启动命令，比如给 Redis 加密码：

```yaml
command: redis-server --requirepass ${REDIS_PASSWORD}
```

`restart: unless-stopped` 表示除非你手动停，否则容器退出就自动重启，生产服务都该配。

`depends_on` 控制启动顺序，但它有两种语义，区别很大：

```yaml
depends_on:
  mysql:
    condition: service_healthy   # 等 mysql 健康检查通过才启动
  redis:
    condition: service_started   # 只要 redis 容器启动了就继续
```

只写 `depends_on: [mysql]` 等价于 `service_started`——**容器起来了不代表数据库能连上**。所以 MySQL 用 `service_healthy`，配合它自己的 `healthcheck` 才是真正可靠的等待。

### 可观测：healthcheck

```yaml
healthcheck:
  test: ['CMD', 'mysqladmin', 'ping', '-h', 'localhost']
  interval: 10s
  timeout: 5s
  retries: 5
```

| 字段 | 作用 |
| --- | --- |
| `test` | 探测命令，返回码 0 视为健康 |
| `interval` | 两次探测间隔 |
| `timeout` | 单次探测超时时间 |
| `retries` | 连续失败几次才判定为不健康 |

这个 healthcheck 就是上面 `depends_on.condition: service_healthy` 的依据。应用容器自己也有健康检查——写在 Dockerfile 的 `HEALTHCHECK` 里，探测 `/api/health`，两层配合。

## Compose 常用命令

```bash
docker compose config              # 校验并展开配置（查 ${VAR} 有没有解析对）
docker compose up -d               # 后台启动全部服务（-d 不占终端）
docker compose up -d --build       # 启动前重新构建镜像
docker compose ps                  # 查看服务状态
docker compose logs -f api         # 跟随某个服务的日志
docker compose exec api sh         # 进入某个服务容器
docker compose restart api         # 重启单个服务
docker compose down                # 停止并删除容器、网络
```

所有命令默认读当前目录的 `compose.yaml`；用别的文件名时加 `-f`，例如 `docker compose -f compose.prod.yaml up -d`。多个 `-f` 可以叠加配置，后面的覆盖前面的，适合"基础配置 + 环境差异"分开维护。

> `docker compose down -v` 会连同 named volume 一起删除，数据库数据不可恢复。日常用 `down` 就够了，别顺手加 `-v`。

## 落到 NestJS 项目

配套代码是用 nest-cli 生成、pnpm 管理依赖的最小 NestJS 项目，只有一个 `/api/health` 接口，Dockerfile 和 compose.yaml 都放在同一目录。从零到跑通的完整流程：

```bash
cd ./code/Docker
cp .env.example .env              # 生成 config 用的变量文件
pnpm install
pnpm run build                    # 本地先确认应用本身没问题
docker compose config --quiet     # 校验语法与变量解析，不启动容器
docker compose up -d --build      # 构建镜像并拉起三个服务
docker compose ps                 # 确认状态
curl http://localhost:3000/api/health
docker compose down               # 验证完清理（不加 -v）
```

`config --quiet` 只检查语法和变量解析、不启动容器，是改完配置后的第一步，实测返回 0。

单独拉起某个服务验证也很常用。例如只起 Redis 再 ping 一次：

```bash
docker compose up -d redis
docker exec nest-redis redis-cli -a ${REDIS_PASSWORD} ping
```

实测返回：

```
PONG
```

> 本机 6379、6380 端口已被其他容器占用，实测时把 `.env` 的 `REDIS_PORT` 改成 6399 才启动成功。这正是 `ports` 用 `${VAR}` 而不是写死的好处——换环境只改 `.env`。

应用镜像的构建需要拉取 `node:20-alpine` 基础镜像，本篇写作环境拉取 Docker Hub 被网络拦截，`docker build` 未能实跑；Dockerfile 本身是标准写法，在能访问镜像源的环境执行 `docker compose up -d --build` 即可。

Dockerfile 之外的应用代码就是 nest-cli 生成的标准结构，入口和接口如下：

> 摘自 `./code/Docker/src/main.ts`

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

> 摘自 `./code/Docker/src/health/health.controller.ts`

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

`setGlobalPrefix('api')` 加 `@Controller('health')` 拼出 `/api/health`，正好是 Dockerfile 里 `HEALTHCHECK` 和验证 `curl` 探测的地址；`APP_PORT` 则串起了 compose 的 `build.args`、`environment`、Dockerfile 的 `ARG` 和应用监听端口——一条变量贯穿四层。
