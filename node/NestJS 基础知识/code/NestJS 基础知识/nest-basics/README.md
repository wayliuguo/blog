# nest-basics —— NestJS 基础知识篇配套工程

《NestJS 基础知识》板块的配套工程，由 `nest new` 生成（CLI 11），保留脚手架原生配置（ESLint 9 flat config / Prettier / Jest 30）。

**本工程不接数据库**：users / orders 数据直接放在 service 内存里，专注演示框架本身——容器、请求处理链、模块化组织。数据库集成（MySQL + TypeORM + 迁移）、Redis、限流等见「NestJS 专题」板块的 `nest-gateway` 工程。

## 怎么跑起来

```bash
pnpm install        # 本工程用 pnpm（pnpm-lock.yaml 为准）
npm run start:dev   # 开发模式，监听 3000
npm run build       # 编译到 dist/
npm run lint        # ESLint（含 --fix）
npm run test        # 单元测试
npm run test:e2e    # e2e 测试
npm run scope       # 作用域与循环依赖演示脚本（自起自关，不占常驻端口）
npm run lifecycle   # 生命周期钩子演示脚本（监听 3000 后自动 app.close()）
```

所有接口都要求带请求头 `Authorization: Bearer demo-token`（全局 AuthGuard 的演示鉴权）。

## 目录结构

```
src/
├── main.ts                    # 启动入口：全局 Guard/Interceptor/Filter/Pipe 注册
├── app.module.ts              # 根模块：全局组件以 APP_* Provider 注册
├── app.controller.ts          # GET / 与 /health
├── common/                    # 横切组件（请求处理链全套）
│   ├── decorators/            # @Roles / @CurrentUser(createParamDecorator) / @Auth 组合装饰器
│   ├── filters/               # HttpExceptionFilter / AllExceptionsFilter
│   ├── guards/                # AuthGuard(token 模拟鉴权) / RolesGuard(@Roles 元数据)
│   ├── interceptors/          # Logging / Timing / Transform(统一响应 {code,data,message})
│   ├── middlewares/           # LoggerMiddleware(类式) / logger(函数式)
│   ├── pipes/                 # ParseIdPipe(自定义管道，全局注册安全)
│   └── types/                 # JwtUser 接口
├── config/                    # @nestjs/config 封装（@Global + forRoot + configuration.ts）
├── demo/                      # 演示脚本与演示服务
│   ├── di/                    # manual-wiring(反面示例) / scope-and-circular(npm run scope)
│   ├── greeting/              # 最简 Injectable 演示
│   └── lifecycle/             # 生命周期钩子演示(npm run lifecycle)
├── modules/
│   ├── users/                 # 用户域：CRUD + 校验 + /users/me(CurrentUser 演示) + admin 角色接口
│   └── orders/                # 订单域：分页 + stats(跨模块注入 UsersService) + errors/*(异常演示)
└── shared/
    └── cache/                 # CacheModule 动态模块教学实现（forRoot / forRootAsync / 注入令牌）
```

## 知识点 → 接口对照

| 知识点 | 接口 | 文档 |
| --- | --- | --- |
| 统一响应/耗时/日志拦截器 | 任意接口看响应体与服务端日志 | 请求处理链 |
| 全局 AuthGuard（403） | 不带 token 请求任意接口 | 请求处理链 |
| `@Redirect` / 路由顺序 | `GET /users/legacy` | 装饰器体系 |
| `createParamDecorator` | `GET /users/me` | 装饰器体系 |
| 组合装饰器 `@Auth` | `GET /admin/users` | 装饰器体系 |
| ValidationPipe + whitelist | `POST /users`（错误体/多余字段） | 数据校验与转换 |
| 自定义管道 ParseIdPipe | `GET /users/abc` | 请求处理链 |
| 内置 HTTP 异常家族 | `GET /orders/errors/:type` | 统一响应与异常体系 |
| 全局模块 ConfigService | `GET /orders/stats`（port 来自配置） | 模块与提供器 |
| 动态模块 forRoot | `GET /health`（cache 字段） | 模块与提供器 |
| 生命周期钩子 | `npm run lifecycle` | 配置与生命周期 |
| 作用域/循环依赖 | `npm run scope` | IoC 与依赖注入 |
