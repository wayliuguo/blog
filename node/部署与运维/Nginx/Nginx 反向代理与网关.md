# Nginx 反向代理与网关

## 为什么生产环境前面要加一层 Nginx

你部署完应用，服务跑在 `3100` 端口，然后呢？直接把 `3100` 暴露给公网会有四个问题：没有域名路由、无法多服务共享 80/443、没有 SSL、没有负载均衡。

Nginx 作为**入口网关**解决这一切——用户只跟 Nginx 打交道，Nginx 把请求分发给背后的服务。

本篇配置逐字来自配套工程 `collab-server/deploy/nginx/collab.conf`（真实文件，部署位置 `/etc/nginx/conf.d/collab.conf`）。

渐进四步：

| 阶段 | 目标 | 你能获得 |
|------|------|---------|
| ① 概念 | 正向代理 vs 反向代理 | 理解 Nginx 的角色 |
| ② 反向代理 | 基本转发 + 请求头 | 能搭起第一层代理 |
| ③ 进阶配置 | WebSocket、负载均衡、Gzip | 覆盖生产常见场景 |
| ④ 架构协作 | Nginx + PM2 + Docker 的分工与架构演进 | 具备架构设计能力 |

---

## ① 概念：正向代理 vs 反向代理

| 类型 | 代理谁 | 例子 |
|------|--------|------|
| 正向代理 | 代理**客户端**访问外部资源 | 公司内网出口 |
| 反向代理 | 代理**服务端**接收请求 | 网关、负载均衡 |

```
正向代理： 客户端 → 代理 → 互联网（代理帮客户端访问）
反向代理： 用户 → Nginx → 后端服务（代理帮后端收请求）
```

> 后端领域说的是**反向代理**：Nginx 收下所有请求，按规则转发给内部服务，并隐藏内部网络结构。

---

## ② 反向代理：基本配置

```nginx
upstream collab_api {
    least_conn;                       # 最少连接优先；单实例时只写一行 server 即可
    server 127.0.0.1:3100;
}

server {
    listen 80;
    server_name collab.example.com;

    # 把 /api/ 开头的请求转发给后端
    location /api/ {
        proxy_pass http://collab_api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

三个关键请求头：

| 请求头 | 作用 |
|--------|------|
| `Host $host` | 保留原始域名，后端才能正确生成链接 |
| `X-Real-IP` | 客户端真实 IP（否则后端只看到 Nginx 的 IP） |
| `X-Forwarded-For` | 转发链上的所有 IP，供后端日志/风控分析 |

> 装了 Nginx 后，**NestJS 的限流看到的是代理 IP**——[协作平台 05 限流](../../NestJS%20进阶/协作平台%2005%20限流)的 IP 维度限流记得在应用层解析 `X-Forwarded-For` 拿真实 IP（NestJS 配 `app.set('trust proxy', true)`）。

---

## ③ 进阶配置：覆盖生产常见场景

### 3.1 WebSocket 代理（实时通信必备）

```nginx
# 没有 Upgrade/Connection 头，socket.io 握手会直接失败
location /socket.io/ {
    proxy_pass http://collab_api;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 300s;      # 长连接空闲超时放宽，避免掉线
    proxy_send_timeout 300s;
}
```

> 对应 [协作平台 01 WebSocket 网关与在线状态](../../NestJS%20进阶/协作平台%2001%20WebSocket%20网关与在线状态)：没有这段配置，前端 WebSocket 会握手失败。`proxy_read_timeout` 默认 60s，长连接空闲超过它就被 Nginx 掐断——**线上"WebSocket 莫名掉线"多半是这个**。

### 3.2 Gzip（JSON API 压缩）

```nginx
gzip on;
gzip_http_version 1.1;
gzip_types application/json text/plain text/css application/javascript;
gzip_min_length 1000;
gzip_comp_level 5;
```

### 3.3 负载均衡（多实例分发）

```nginx
upstream collab_api {
    least_conn;                       # 最少连接优先
    server 127.0.0.1:3100;
    server 127.0.0.1:3101;
}

server {
    location /api/ {
        proxy_pass http://collab_api/;   # 转发给 upstream 组
    }
}
```

| 负载策略 | 说明 |
|---------|------|
| 默认（轮询） | 依次分发，权重相同 |
| `least_conn` | 分给当前连接最少的实例 |
| `ip_hash` | 同一 IP 固定到同一实例（需 Session 的场景） |

> 协作平台是长连接场景：socket.io 多实例还需配合 Redis Adapter 做跨实例广播，那是另一层的水平扩展（单机先用 PM2 cluster 概念理解分工即可）。

---

## ④ 架构协作：Nginx、PM2、Docker 谁干什么

### 4.1 各组件职责

| 组件 | 职责 |
|------|------|
| **Nginx** | 接收请求、SSL 终结、静态文件、反向代理、负载均衡 |
| **PM2** | Node 进程管理、故障恢复、内存管理（见 [PM2 进程管理](../PM2/PM2%20进程管理)） |
| **Docker** | 环境隔离、一致性部署、服务编排（见 [Docker Compose 编排](../Docker/Docker%20Compose%20编排)） |
| **Redis** | 缓存 / 队列 / 在线状态 |

### 4.2 三种部署架构

**架构一：纯 Docker 部署**（现代默认）

```
┌─────────────────────────────────────────┐
│          Docker Compose                 │
│  ┌─────────┐  ┌─────────┐  ┌────────┐  │
│  │  Nginx   │  │  App    │  │ Redis  │  │
│  └────┬─────┘  └────┬────┘  └───┬────┘  │
│       │              │           │       │
│  ┌────┴──────────────┴───────────┴────┐ │
│  │              collab_net             │ │
│  └─────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

**架构二：PM2 + Nginx 传统部署**（裸机多实例）

```
Nginx (80/443) 反向代理 + 负载均衡
   ├── PM2 collab-server #1（cluster）
   └── PM2 collab-server #2（cluster）
          ↓
       Redis
```

**架构三：Docker + 容器内 PM2**（生产项目模式）

```
Nginx (80/443)  ← 宿主机，唯一公网入口
   └── Docker 容器（PM2 fork 管理单进程）× N 副本
          ↓
       Redis（宿主机 Docker 或云服务）
```

> 从架构一到架构三的演进主线：**Nginx 始终保持"唯一入口"**；变化的只是背后的 Node 进程由谁管理（裸机 PM2 → 容器 → 编排平台）。这也解释了为什么 compose 里端口要绑 `127.0.0.1`——把公网流量全部让给 Nginx。

---

## 与前后篇章的衔接

| 相关文档 | 衔接点 |
|---------|--------|
| [PM2 进程管理](../PM2/PM2%20进程管理) | Nginx 背后就是 PM2 管的 Node 进程 |
| [Docker Compose 编排](../Docker/Docker%20Compose%20编排) | compose 里端口绑定 `127.0.0.1`，正是为了只让 Nginx 访问 |
| [生产部署实战](../生产部署实战) | 完整架构如何落地 |
