# IoC 与依赖注入

IoC（控制反转）是 NestJS 的地基：**对象的创建和依赖组装交给容器，你的类只声明"我需要什么"**。

## 为什么需要 DI：手动组装的代价

`manual-wiring.ts` 演示了没有 IoC 时的写法：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/demo/di/manual-wiring.ts`（反面示例，随项目一起编译，不接入 AppModule）

```ts
import { Injectable } from '@nestjs/common'

// 本文件演示"没有 IoC"时的写法：自己 new、自己组装依赖链。
// 依赖越深，这种写法的耦合就越重（改构造方式要改所有调用点、单测无法替换 Mock）。

class UserService {
    findAll() {
        return [{ id: 1, name: '张三' }]
    }
}

class UserController {
    private userService = new UserService() // 手动创建

    getUsers() {
        return this.userService.findAll()
    }
}
```

手动 `new` 的问题不是"能不能跑"，而是三个：

1. **耦合固化**。`UserService` 改构造函数（比如要传 `db` 参数），所有调用点都得改。
2. **无法替换**。单测想测 `UserController` 但不想连真数据库——new 出来的依赖换不成 Mock。
3. **生命周期混乱**。谁该单例、谁该每次新建，散落在各处的 `new` 里没法统一管理。

DI 的做法是反转：类只声明"我需要 `UserService`"（构造函数参数），容器负责造出来传进来。

## @Injectable 与构造函数注入

> 摘自 `./code/NestJS 入门/nestjs-basics/src/demo/greeting/greeting.service.ts`（运行：`npm start`）

```ts
import { Injectable } from '@nestjs/common'

@Injectable()
export class GreetingService {
    hello(name: string): string {
        return `Hello, ${name}!`
    }
}
```

`@Injectable()` 不是摆设——它让 TypeScript 在编译时为这个类生成 `design:paramtypes` 元数据（构造函数参数类型列表），容器读的就是这份元数据。**没有装饰器的类不会生成该元数据，注入会失败**——这是"为什么我的 service 注入不进去"最常见的原因。

注入发生在构造函数：

```ts
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}  // 容器传入实例
    // ...
}
```

容器是怎么把依赖递归造出来、又为什么默认单例的，见[《IoC 与依赖注入原理》手写容器一节](/node/NestJS%20进阶/IoC%20与依赖注入原理)；本篇只关注怎么用。

## 注入令牌：类、字符串、Symbol

构造函数按类型注入是"类令牌"——`UsersController` 直接写 `usersService: UsersService`，容器拿类名当令牌查实例。当依赖不是类（配置对象、连接实例、接口实现）时，就得用字符串/Symbol 令牌 + `@Inject` 显式声明。

一条完整的令牌链路分三处：**模块里声明令牌 → 根模块传入配置 → 服务里消费**。以 `CacheModule` 为例，它把 `{ ttl }` 配置通过 `'CACHE_OPTIONS'` 令牌注进 `CacheService`。

声明令牌的地方是动态模块的 `forRoot` / `forRootAsync`：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/shared/cache/cache.module.ts`（运行：`npm start`）

```ts
@Module({})
export class CacheModule {
    // forRoot：同步配置，导入时直接把参数传进来
    static forRoot(options: CacheModuleOptions): DynamicModule {
        return {
            module: CacheModule,
            providers: [
                {
                    provide: 'CACHE_OPTIONS',
                    useValue: options
                },
                CacheService
            ],
            exports: [CacheService]
        }
    }

    // forRootAsync：异步配置，从 ConfigService 里读（ConfigModule 是 @Global，所以这里能直接注入）
    static forRootAsync(): DynamicModule {
        return {
            module: CacheModule,
            providers: [
                {
                    provide: 'CACHE_OPTIONS',
                    useFactory: (config: ConfigService) => ({
                        ttl: config.get<number>('cache.ttl') ?? 60
                    }),
                    inject: [ConfigService]
                },
                CacheService
            ],
            exports: [CacheService]
        }
    }
}
```

同样的令牌 `'CACHE_OPTIONS'`，`forRoot` 用 `useValue` 直接挂传入的对象，`forRootAsync` 用 `useFactory` + `inject` 从 `ConfigService` 现算——**令牌是消费端唯一的契约，怎么造它对消费端透明**。

根模块在 `imports` 里选一种方式传入：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/app.module.ts`（运行：`npm start`）

```ts
@Module({
    imports: [
        ConfigModule, // @nestjs/config 包装：isGlobal，所有模块不用 imports 也能注入 ConfigService
        CacheModule.forRoot({ ttl: 60 }), // 动态模块：把配置在导入时传进去
        UsersModule, // 业务模块
        OrdersModule // 业务模块，它自己 imports 了 UsersModule
    ],
```

服务里用 `@Inject(令牌)` 取出：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/shared/cache/cache.service.ts`（运行：`npm start`）

```ts
@Injectable()
export class CacheService {
    private readonly store = new Map<string, { value: any; expireAt: number }>()

    constructor(
        @Inject('CACHE_OPTIONS') private readonly options: { ttl: number } // 动态模块传进来的配置
    ) {}

    set(key: string, value: any): void {
        this.store.set(key, { value, expireAt: Date.now() + this.options.ttl * 1000 })
    }
```

`options.ttl` 就是从 `app.module.ts` 传进来的 `60`。三个文件缺一个，启动就会报 `Nest can't resolve dependencies of the CacheService`。

令牌的三类写法对照：

| 令牌类型 | 声明 | 消费 | 适用 |
|:---|:---|:---|:---|
| 类 | `{ provide: GreetingService, useClass: GreetingService }`（或直接写在 `providers` 里） | `constructor(private readonly svc: GreetingService)` | 绝大多数场景，默认按类型注入 |
| 字符串 | `{ provide: 'CACHE_OPTIONS', useValue: options }` | `@Inject('CACHE_OPTIONS') options` | 配置对象、第三方实例；建议常量化防拼错 |
| Symbol | `{ provide: CONFIG, useValue: {...} }`（`export const CONFIG = Symbol('CONFIG')`） | `@Inject(CONFIG) config` | 天然不冲突，适合库代码，示例见[专题篇](/node/NestJS%20进阶/IoC%20与依赖注入原理) |

`useClass` / `useValue` / `useFactory` 是"令牌怎么造"，和令牌类型是两件事——上面的对照表按令牌分，声明方式在两种 `forRoot` 里各演示了一种。

## 三种作用域：DEFAULT / REQUEST / TRANSIENT

默认全单例不总是对的——想在每个请求里拿到"当前请求"上下文（请求 ID、当前用户），就需要别的生命周期。配套工程 `scope-and-circular.ts` 用实例编号实验把三种作用域跑给你看：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/demo/di/scope-and-circular.ts`（运行：`npm run scope`）

```ts
// DEFAULT（默认）：单例模式，整个应用共享一个实例
@Injectable()
export class SingletonService {}

// REQUEST：每个请求创建一个新实例
@Injectable({ scope: Scope.REQUEST })
export class RequestScopedService {
    constructor(@Inject(REQUEST) private request: Request) {}
}

// TRANSIENT：每次注入都创建一个新实例
@Injectable({ scope: Scope.TRANSIENT })
export class TransientService {}
```

实跑输出（编号稳定 = 同一实例）：

```text
=== 1) 只注入单例 + 瞬态 ===
GET /singleton → {"controller":1,"singleton":2,"transient":3}   两次请求完全相同
=== 2) 注入请求作用域：控制器被传染 ===
GET /scope → {"controller":4,"singleton":2,"transient":5,"transientInProbe":6,...}   第 1 次
GET /scope → {"controller":9,"singleton":2,"transient":10,"transientInProbe":6,...}  第 2 次
```

三个结论（都能从编号读出来）：

1. **DEFAULT**：controller 和 singleton 两次请求编号不变，全局一个实例。
2. **REQUEST**：注入它的控制器每次请求都被重建（4→9），请求作用域服务每次都是新的——所以 `@Inject(REQUEST)` 才能安全地拿当前请求。
3. **TRANSIENT**：同一请求里两处注入是两个实例（5 与 6 不同）；而**单例持有者（transientInProbe=6）只在自身创建时注入一次**，之后一直用那份——瞬态的"每次"指的是每次注入动作，不是每次使用。

还有一条最重要的警告——**作用域会沿依赖链向上传染**。实跑第 3 组：

```text
=== 3) 单例 ReportService 注入了请求作用域的 RequestLogger ===
GET /cascade → {"controller":13,"reportService":14,...}   第 1 次
GET /cascade → {"controller":16,"reportService":17,...}   第 2 次 —— reportService 每次重建！
```

`ReportService` 本来是单例，但注入了请求作用域的 `RequestLogger`，它就被"传染"成请求作用域。依赖链上任何一环是 REQUEST，整条链每请求都重建——**性能敏感的服务千万别随手注入请求作用域组件**（要请求上下文，用 `@CurrentUser` 参数装饰器或 AsyncLocalStorage 这类透传方式更轻）。

## 循环依赖：forwardRef 打破依赖环

A 依赖 B、B 又依赖 A（如 UserService 查订单、OrderService 查用户），容器按拓扑序实例化会卡死。解法是双方都用 `forwardRef` 声明"这个依赖稍后再解析"：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/demo/di/scope-and-circular.ts`（运行：`npm run scope`）

```ts
@Injectable()
export class UserService implements IUser {
    constructor(
        @Inject(forwardRef(() => OrderService))
        private readonly orderService: IOrder
    ) {}

    get peer(): IOrder {
        return this.orderService
    }
}

@Injectable()
export class OrderService implements IOrder {
    constructor(
        @Inject(forwardRef(() => UserService))
        private readonly userService: IUser
    ) {}

    get peer(): IUser {
        return this.userService
    }
}
```

模块之间互相 imports 时同理，双方 `imports: [forwardRef(() => OtherModule)]`。实跑验证环是闭的：

```text
=== 4) 服务间循环依赖（forwardRef）===
GET /cycle → {"userService":19,"userServiceSees":20,"orderService":20,"orderServiceSees":19,"cycleClosed":true}
```

`cycleClosed: true`——两边互相拿到对方且是同一组实例。但要明白：**forwardRef 是逃生舱不是设计**。出现循环依赖先想依赖方向是不是不对（抽出第三个服务），拆不开再 forwardRef。同一个文件里互相引用还有个 TDZ 陷阱：元数据在类定义时求值，后声明的类还在暂时性死区，会报 `Cannot access 'OrderService' before initialization`——脚本注释里给了完整解释。
