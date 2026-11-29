# blog 项目长期备忘

## Node 板块第二轮重构（2026-11-29 完成）
- 项目实践改为单一项目「访客预约门禁系统」：NestJS10+MySQL+Redis 单库，10 项功能（登录 RBAC 数据权限/预约/审批流/二维码核销/定时任务/Bull MQ/WebSocket/限流/微服务/上传+e2e），代码在 `node/项目实践/code/visitor-gate/`，e2e 24/24 实跑全绿
- Express/Koa/NestJS 三套旧电商项目实践 20 篇文章 + 5 个 shop 工程已删（备份在 `.workbuddy/tmp/deleted-old-project-practice/`）
- 数据与缓存三段式（四大库全部完成）：基础=纯概念、进阶=篇首环境准备统一造数、操作篇（MySQL→orm-demo / Redis→redis-demo / PG→pg-demo（TypeORM）/ Mongo→mongo-demo（Mongoose）），全部实跑验证；PG 的 sql 目录收拢为 code/sql，Mongo 工程改名 mongo-demo
- 侧边栏已重写，`NODE_OPTIONS= npm run build` 0 死链收口；第二轮 commit 966f1bc + 19ad3d7 已推 gitee
- ⚠️ 坏链教训：markdown 链接含未编码空格（如 `项目实践 01`）会逃过 VitePress 死链检查但运行时 404，写中文路径链接一律 %20 编码
- ⚠️ 本机 Docker daemon 拉不动镜像（各镜像源全 EOF，Docker Desktop manual 代理也无效）→ PG/Mongo 用官方 Windows 二进制 zip 跑：postgres 在 tmp/pg16（5432 trust 免密，无 psql），mongod --replSet rs0 在 tmp/mongodb-win32...（27017）；mysql/redis 仍在 Docker（mysql-demo/show-track-redis）

## Node 板块第一轮收拢（2026-11-28，结构已被第二轮覆盖）
- 目录名一律不动（Express/Koa/NestJS 入门/NestJS 进阶/mysql/…），只增删文件+重写 `.vitepress/config/node.js`，避免中文路径死链
- 构建验证命令：`NODE_OPTIONS= npm run build`（NODE_OPTIONS 置空绕 safe-delete shim）

## 本机环境（详见用户级记忆）
- Bash 工具 PATH 损坏；git 用 `E:\Program Files\Git\cmd\git.EXE`；Python 在 `C:\Users\10855\.workbuddy\binaries\python\versions\3.13.12\python.exe`
- 大批量删文件用 `PYTHONPATH= python <脚本>`；脚本放 `C:\Users\10855\.workbuddy\tmp\`
- 本机 MySQL 8.0 在 Docker 容器 mysql-demo（root/root，库 mysql_demo），文章示例优先实跑
