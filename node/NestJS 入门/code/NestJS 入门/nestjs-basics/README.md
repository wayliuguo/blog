# nestjs-basics —— 用真实 @nestjs/* 写一遍「入门篇」

`nestjs-mini` 是**手写的框架内核**（用来讲清装饰器 / DI / 请求处理链"内部怎么实现"）；
`nestjs-basics` 是**真实 NestJS 写出来的应用**（用来说清"业务代码该怎么写"）。

两者分工明确：讲**机制与原理**的代码块摘自 `nestjs-mini/index.ts`，讲**真实写法**的代码块摘自本目录。

## 目录结构

```
nestjs-basics/
├── .env                                    # 所有环境共用的默认值
├── .env.development                        # 开发环境覆盖项（NODE_ENV=development 时加载）
├── .env.production                         # 生产环境覆盖项（NODE_ENV=production 时加载）
├── nest-cli.json                           # Nest CLI 配置：sourceRoot / 构建选项
├── package.json
├── tsconfig.json
├── src/
│   ├── main.ts                             # 应用入口：全局管道 / 守卫 / 拦截器 / 过滤器、原生中间件、监听端口
│   ├── app.module.ts                       # 根模块：imports + 自定义 Provider + APP_* 全局组件 + 中间件配置
│   ├── app.controller.ts                   # 根控制器：消费自定义 Provider（'GREETING' / 'DB_CONNECTION'）
│   ├── common/                             # 与业务无关的通用组件
│   │   ├── decorators/
│   │   │   ├── auth.decorator.ts           # createParamDecorator 取 request.user
│   │   │   ├── roles.decorator.ts          # SetMetadata 写标签
│   │   │   └── current-user.decorator.ts   # 自定义参数装饰器（返回值注入到形参）
│   │   ├── filters/
│   │   │   ├── http-exception.filter.ts    # @Catch(HttpException)
│   │   │   └── all-exceptions.filter.ts    # @Catch() 兜全部
│   │   ├── guards/
│   │   │   ├── auth.guard.ts               # ExecutionContext、getHandler()、写 request.user
│   │   │   └── roles.guard.ts              # Reflector 读取 @Roles 元数据
│   │   ├── interceptors/
│   │   │   ├── logging.interceptor.ts      # tap 打印前后
│   │   │   ├── timing.interceptor.ts       # 耗时统计
│   │   │   └── transform.interceptor.ts    # map 统一响应格式
│   │   ├── middlewares/logger.middleware.ts # 类式中间件 + 函数式中间件
│   │   ├── pipes/parse-id.pipe.ts          # 自定义管道（只处理 :id 路径参数）
│   │   └── types/jwt-user.interface.ts     # request.user 的形状（类型定义，运行时不产出代码）
│   ├── config/
│   │   ├── configuration.ts                # 唯一读 process.env 的地方：转成带命名空间的配置对象
│   │   └── config.module.ts                # @nestjs/config 包装：isGlobal + envFilePath + load
│   ├── database/
│   │   ├── database.module.ts              # TypeOrmModule.forRootAsync（需要本地 MySQL，未接入 AppModule）
│   │   ├── database.options.ts             # 按 ConfigService 组装 DataSourceOptions
│   │   └── entities/
│   │       ├── user.entity.ts              # TypeORM 实体
│   │       └── relations.entity.ts         # 实体关系速查：一对多 / 多对一 / 多对多
│   ├── modules/                            # 业务模块
│   │   ├── users/
│   │   │   ├── users.module.ts             # providers / exports
│   │   │   ├── users.controller.ts         # @Controller + 参数装饰器 + @HttpCode + @Redirect + @Use*
│   │   │   ├── admin.controller.ts         # @Roles('admin') + @UseGuards(RolesGuard)
│   │   │   ├── users.service.ts            # @Injectable + 应用生命周期钩子
│   │   │   ├── users.repository.module.ts  # TypeOrmModule.forFeature（需要数据库，未接入 AppModule）
│   │   │   └── dto/
│   │   │       ├── create-user.dto.ts      # class-validator 声明式校验
│   │   │       └── update-user.dto.ts
│   │   └── orders/
│   │       ├── orders.module.ts            # imports UsersModule / CacheModule + 函数式中间件
│   │       ├── orders.controller.ts        # 订单路由
│   │       ├── orders.service.ts           # 构造函数注入 ConfigService + 复用 UsersService
│   │       └── order-transaction.service.ts # QueryRunner 事务（需要数据库，未接入 AppModule）
│   ├── shared/                             # 可复用的基础能力
│   │   ├── cache/
│   │   │   ├── cache.module.ts             # 动态模块：forRoot / forRootAsync + DynamicModule
│   │   │   ├── cache.options.ts            # 动态模块的配置类型
│   │   │   └── cache.service.ts            # 内存缓存实现（无外部依赖，能真跑）
│   │   └── redis/
│   │       ├── redis.module.ts             # 通用模块 re-export + ioredis 客户端提供器
│   │       ├── redis.service.ts            # get/set/del 与缓存语义封装
│   │       └── demo-run.ts                 # Redis 演示的独立运行入口（npm run redis，需要本地 Redis）
│   └── demo/                               # 纯演示代码，讲清某个机制但不参与业务
│       ├── di/
│       │   ├── manual-wiring.ts            # 反面示例：没有 IoC 时的手动组装（随项目编译，不接入 AppModule）
│       │   └── scope-and-circular.ts       # 三种作用域实例编号实验 + forwardRef 破环（npm run scope）
│       ├── greeting/greeting.service.ts    # useClass 绑定的那个类
│       └── lifecycle/
│           ├── lifecycle-demo.service.ts   # onModuleInit / onApplicationBootstrap 等钩子演示
│           └── demo-run.ts                 # 钩子演示的独立运行入口（npm run lifecycle）
└── test/
    ├── jest-e2e.json                       # e2e 专用 jest 配置（testRegex 只认 .e2e-spec.ts）
    └── app.e2e-spec.ts                     # supertest 打真实 HTTP：守卫 / 管道 / 过滤器 / 服务全链路
```

## 怎么跑起来

```bash
npm install          # 安装 @nestjs/* / @nestjs/cli / typeorm / class-validator 等依赖
npm start            # nest start：先编译再跑 dist/main.js，监听 3000
npm run start:dev    # nest start --watch：改代码自动重启（开发推荐）
npm run build        # nest build：类型检查 + 产出 dist/
npm run test:e2e     # jest + supertest 起真实应用跑 e2e
```

脚本用的是 `nest new` 脚手架的标准命令（`start` / `start:dev` / `start:debug` / `start:prod` / `build`），
配置在 `nest-cli.json` 与 `tsconfig.build.json`。`lifecycle` / `redis` / `scope` 是独立的 demo 入口，
用 `ts-node` 直接跑，不走 CLI。

`tsconfig.json` 必须开启 `experimentalDecorators` 与 `emitDecoratorMetadata`——后者是 DI 容器能读到
`design:paramtypes` 的前提。

所有请求都要带 `Authorization` 头（`AuthGuard` 是全局守卫）：

```bash
curl http://localhost:3000/users
# → 403 {"code":403,"message":"Forbidden resource",...}

curl -H "Authorization: Bearer demo-token" http://localhost:3000/users
# → 200 {"code":0,"data":[{"id":1,"name":"张三",...}],"message":"success"}
```

## 配置从哪来

启动时 `ConfigModule` 按 `NODE_ENV` 决定加载顺序：先读 `.env.<NODE_ENV>`，再用 `.env` 兜底，
最后统一交给 `configuration.ts` 转成嵌套对象。业务代码只注入 `ConfigService` 取值：

```ts
config.get<string>('database.host')
```

跨环境切换只改环境变量，不改代码：

```bash
NODE_ENV=production npm start   # 读 .env.production，synchronize 自动变 false
```

## 预期行为（实测）

| 请求 | 结果 |
| --- | --- |
| `GET /`（无 Authorization） | `403 Forbidden resource`（全局 `AuthGuard` 拦下） |
| `GET /`（带 token） | `200 {"code":0,"data":"Hello, NestJS!","message":"success"}`（`TransformInterceptor` 统一包装） |
| `GET /users` | `200`，返回内存里的两个用户 |
| `GET /users/1` | `200`，单个用户 |
| `GET /users/999` | `404 {"code":404,"message":"用户 999 不存在",...}`（Service 抛 `NotFoundException`，被 Filter 统一成标准错误体） |
| `GET /users/abc` | `400 {"code":400,"message":"ID 必须是正整数",...}`（`ParseIdPipe` 校验失败） |
| `GET /users/1/detail?page=2` | `200`，回显 `@Param` / `@Query` / `@Headers` / `@Ip` |
| `GET /admin/users` | `200`（`@Roles('admin')` + `RolesGuard` 放行） |
| `POST /users` 合法体 | `201`（`@HttpCode(201)`），DTO 通过校验 |
| `POST /users` 带 `role` 字段 | `400 ["property role should not exist"]`（`forbidNonWhitelisted: true`） |
| `POST /users` 姓名字符过短 | `400 ["姓名至少 2 个字符"]`（class-validator 消息） |
| `POST /users` 邮箱格式错误 | `400 ["邮箱格式不正确"]` |
| `GET /orders/stats` | `200`，`OrdersService` 复用了 `UsersModule` 导出的 `UsersService`，`port` 来自 `ConfigService` |
| `GET /users/legacy` | `301 Moved Permanently`（`@Redirect('/users', 301)`） |

## 哪些文件没有接入 AppModule

`src/database/`、`src/modules/users/users.repository.module.ts`、`src/modules/orders/order-transaction.service.ts`
需要**本地 MySQL**，`TypeOrmModule.forRootAsync` 连不上会直接让应用启动失败，所以它们没有写进 `AppModule`。
它们的代码本身是完整可复制的：配好数据库后，把 `DatabaseModule`、`UsersRepositoryModule` 加进
`AppModule` 的 `imports` 即可。

`users.service.ts` 因此先用内存数组演示业务逻辑，接上数据库后把这一层换成注入 `Repository<User>` 即可。

同理 `src/shared/redis/` 与 `src/demo/*` 下的 `demo-run.ts` 都是独立入口（`npm run redis` / `npm run lifecycle`
/ `npm run scope`），用 `NestFactory.createApplicationContext` 只起容器不起 HTTP。

## 和 nestjs-mini 的对照

| 能力 | nestjs-mini（手写内核） | nestjs-basics（真实框架） |
| --- | --- | --- |
| 装饰器 | 自己用 `Reflect.defineMetadata` 实现 `@Module` / `@Get` | 直接用 `@nestjs/common` 的装饰器 |
| DI 容器 | 手写 `Container.resolve` 递归解析 `design:paramtypes` | `@Injectable` + 构造函数注入，容器由框架提供 |
| 请求处理链 | 手写 `executeRequestChain`，靠方法名探测 | Guard / Pipe / Interceptor / Filter 各自独立成类，用装饰器或 `APP_*` 注册 |
| 路由 | `prefix + path` 拼字符串 + 正则匹配 | `RouterExplorer` 扫描元数据生成路由表 |
| 配置 | 无（直接读 `process.env`） | `@nestjs/config` + `configuration.ts`，按命名空间取值 |
| 运行 | `npm start` → 单个 `index.ts` | `npm start` → `nest start` |
