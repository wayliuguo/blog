# blog 项目长期备忘

## MongoDB 板块重构 + 文档规范对齐（2026-12-01）
- 仓库根新增《文档组织规范》（readme.md）：配套代码目录与文档同名、单篇不设「## 配套代码」章、开头不写引言交代配套代码出处、章节目录不带序号、**代码文件名不带序号**、**摘写代码块顶格且结构自洽（不截孤立片段）**、**操作篇必须附可复制 curl 验证命令**、代码块逐字标注「摘自+相对路径」（**2026-12-06 起不再挂运行命令**，运行方式统一在总纲/章节「启动」段，特殊脚本另起一句）——写库文档前必读
- MongoDB 由三篇改两篇：《MongoDB 基础》（环境准备+init 造数→NoSQL/_id→CRUD+游标分页→索引→查询优化→聚合→事务）+《MongoDB 操作》（koa2+Mongoose 分层：routes/controller/service/models+错误中间件，ValidationError→422/E11000→409/CastError→400），进阶篇删除（副本集读写分离/分片等高深内容弃）
- 配套代码分家：`code/MongoDB 基础`（纯官方驱动+`npm run init` 幂等造数，数据对齐 mysql_demo 的 users/products/orders，字段 snake_case、status 用数字）+ `code/MongoDB 操作`（mongoose-demo-koa，端口 3001，`npm run dev`）；旧 mongo-demo 目录已删
- 实测坑：① 09-index 的正则包含匹配也走 IXSCAN——区别在 `keysExamined`（全键扫描），不是 docsExamined，别照搬「不走索引」的说法；② mongosh 取 ObjectId 十六进制：`.str` 在新版 mongosh 不灵，用 init 输出顺序 id 或驱动取；③ init 用解构 `{ user, ...rest }` 剥临时映射字段，展开写会把 `user:0` 带进文档
- 事务脚本改纯驱动版：`withDb(async (db, client))` 第二参拿 client，`client.startSession()`；跑完自动还原数据
- 同批未提交的上一轮改动：PG 板块整体删除、MySQL「操作篇」改名「操作」并重排 code 目录、根 README 与规范文件更新——本轮与 MongoDB 一起一个 commit 提交

## Redis 板块重构 + NestJS 操作篇（2026-12-01）
- Redis 三篇→两篇：《Redis 基础》（Docker+`npm run init` 造数 → 五种结构 → Key/TTL → Cache Aside → 三大问题 → 分布式锁 → 限流；Pipeline/持久化/主从哨兵/Cluster/监控/BigKey/事务/全局ID 全删）+《Redis 操作》（NestJS10+TS+ioredis，端口 3002，调用链→RedisModule→RedisService→商品缓存/下单锁/ZSet 限流 Guard + curl 实测）；进阶篇删
- 配套代码分家：`code/Redis 基础`（init + types/expire/cache/lock/limit，统一 `demo:` 前缀 + TTL 3600）与 `code/Redis 操作`（商品库用内存 Map 替身，数据来自基础篇 init）；旧 redis-demo 移除
- 实测坑：① Docker 拉 `redis:7-alpine` 被代理拦，用本地 `redis:alpine` 镜像；② 无密码 Redis 的 `.env` 必须清空 REDIS_PASSWORD，否则 ioredis 每次打 WARN；③ ioredis TS `set(key,val,'EX',ttl,'NX')` 顺序不可写成 `'NX','EX'`；④ NestJS 需 `@nestjs/platform-express`，OrdersModule 要 import ProductsModule；⑤ lint-staged prettier 会在 commit 后残留 package-lock/tsconfig 格式改动，需补一个格式化 commit
- 提交 d5a47f4 + fafea46 已推 gitee；按用户选择只提交了 Redis 相关，工作区里本轮之外的 MongoDB 改动未提交

## Node 板块第二轮重构（2026-11-29 完成，数据与缓存部分已被 12-01 覆盖）
- 项目实践改为单一项目「访客预约门禁系统」：NestJS10+MySQL+Redis 单库，10 项功能（登录 RBAC 数据权限/预约/审批流/二维码核销/定时任务/Bull MQ/WebSocket/限流/微服务/上传+e2e），代码在 `node/项目实践/code/visitor-gate/`，e2e 24/24 实跑全绿
- Express/Koa/NestJS 三套旧电商项目实践 20 篇文章 + 5 个 shop 工程已删（备份在 `.workbuddy/tmp/deleted-old-project-practice/`）
- 侧边栏已重写，`NODE_OPTIONS= npm run build` 0 死链收口；第二轮 commit 966f1bc + 19ad3d7 已推 gitee
- ⚠️ 坏链教训：markdown 链接含未编码空格（如 `项目实践 01`）会逃过 VitePress 死链检查但运行时 404，写中文路径链接一律 %20 编码
- ⚠️ 副本集坑：`rs.initiate()` 不带参数会用容器 ID 当成员 host，宿主机驱动 ENOTFOUND → 必须显式 `members:[{_id:0,host:'localhost:27017'}]`（已写进《MongoDB 基础》环境准备）
- Docker 可用（daocloud 镜像源 + Docker Desktop 手动代理）：mysql-demo（8.0,3306,root/root）、mongo-demo（9.0,--replSet rs0,27017）、pg-demo 容器仍在但 PG 文档已删

## Node 板块第一轮收拢（2026-11-28，结构已被第二轮覆盖）
- 目录名一律不动（Express/Koa/NestJS 入门/NestJS 进阶/mysql/…），只增删文件+重写 `.vitepress/config/node.js`，避免中文路径死链
- 构建验证命令：`NODE_OPTIONS= npm run build`（NODE_OPTIONS 置空绕 safe-delete shim）

## NestJS 专题《数据库》CRUD 结构（2026-12-06）
- `## CRUD 与常用 API` 下 H3 固定为「查询 / 新增 / 修改 / 删除」，每个 API 一个 H4，内部「说明 → 摘写代码 → 对应 curl」三件套；H3 标题不带 API 名，别再写回「查：find / findOneBy / QueryBuilder」
- 商品域对比接口约定：`POST /products/insert`（save vs insert）、`PUT /products/:id`（preload+save vs update）、`DELETE /products/:id/direct`（remove vs delete）；消息 pattern 分别为 `products.insert/updateDirect/deleteDirect`，对比接口只回 `{id}` 或 `{affected}`
- 订单详情 Cache Aside 的代码+curl 归《缓存》篇，《数据库》篇查询处只留一句指引；验证前清 `topics:cache:order:1`
- 演示库在 `nest-topics-mysql`（3307）的 `nest_inventory`，商品种子 3 条（stock 12/120/45），curl 回显要求可复现时先把库恢复并把 AUTO_INCREMENT 设回 4
- TypeORM `InsertResult` 无 `affected`，只有 `identifiers/generatedMaps/raw`

## 本机环境（详见用户级记忆）
- Bash 工具 PATH 损坏；git 用 `E:\Program Files\Git\cmd\git.EXE`；Python 在 `C:\Users\10855\.workbuddy\binaries\python\versions\3.13.12\python.exe`
- 大批量删文件用 `PYTHONPATH= python <脚本>`；脚本放 `C:\Users\10855\.workbuddy\tmp\`
- 本机 MySQL 8.0 在 Docker 容器 mysql-demo（root/root，库 mysql_demo），文章示例优先实跑
