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

## 容器解析原理：递归 + 单例缓存

配套工程 `nestjs-mini` 用约 400 行手写了容器核心，`resolve` 方法就是全部秘密：

> 摘自 `./code/NestJS 入门/nestjs-mini/index.ts`（在 nestjs-mini 目录下运行：`npm start`）

```ts
class Container {
    // 单例缓存：token（类）→ 实例
    // 这样每个 Provider 在整个应用中只有一个实例（单例模式）
    private instances = new Map<any, any>()

// …
    resolve<T>(token: any): T {
        // 单例检查：如果已经创建过，直接返回
        // 这保证了整个应用中同一个 Provider 只有一个实例
        if (this.instances.has(token)) {
            return this.instances.get(token)
        }

        // 关键步骤：读取构造函数的参数类型
        // design:paramtypes 是 TypeScript 编译时自动生成的元数据
        // 例如 constructor(userService: UserService) 会生成 [UserService]
        // 注意：只有被装饰器修饰的类才会生成这个元数据
        const paramTypes: any[] = Reflect.getMetadata('design:paramtypes', token) || []

        // 递归解析每个参数的依赖
        // 比如 paramTypes = [UserService, Logger]
        // 就会调用 resolve(UserService) 和 resolve(Logger)
        const args = paramTypes.map(paramType => this.resolve(paramType))

        // 用解析好的依赖实例化类
        // 等价于 new token(arg1, arg2, ...)
        const instance = new token(...args)

        // 缓存为单例
        this.instances.set(token, instance)

        return instance
    }
}
```

解析 `UserController` 的完整递归过程：

```
resolve(UserController)
  ├─ 读 design:paramtypes → [UserService]
  ├─ resolve(UserService)
  │    ├─ 读 design:paramtypes → []（无依赖）
  │    ├─ new UserService()
  │    └─ 返回实例
  ├─ new UserController(userServiceInstance)
  └─ 返回实例
```

三个推论值得记住：

1. **默认全单例**：实例缓存进 Map，第二次 resolve 直接命中——这就是为什么 service 里挂个内存计数器能跨请求累计。
2. **依赖图在启动时构建**：任何依赖缺令牌、循环引用，都在启动时报错（见[总纲](/node/NestJS%20入门/总纲)启动四步）。
3. **参数类型即注入依据**：所以 `emitDecoratorMetadata` 必须开、`reflect-metadata` 必须第一个 import。

## 注入令牌：类、字符串、Symbol

构造函数按类型注入是"类令牌"。当依赖不是类（配置对象、连接实例、接口实现）时，用字符串/Symbol 令牌 + `@Inject` 显式声明：

> 摘自 `./code/NestJS 入门/nestjs-basics/src/shared/cache/cache.service.ts`（运行：`npm start`）

```ts
    constructor(
        @Inject('CACHE_OPTIONS') private readonly options: { ttl: number } // 动态模块传进来的配置
    ) {}
```

> 摘自 `./code/NestJS 入门/nestjs-basics/src/app.module.ts`（运行：`npm start`）

```ts
        // useClass：Token 是字符串 'GREETING'，Nest 会 new GreetingService() 后挂到这个 Token 上
        { provide: 'GREETING', useClass: GreetingService },
        // useFactory：需要运行时逻辑（或异步）时用，inject 声明工厂函数的依赖
        {
            provide: 'DB_CONNECTION',
            useFactory: (config: ConfigService) => ({ host: config.get('database.host') }),
            inject: [ConfigService]
        },
```

三段对应关系：`provide`（令牌）→ `useValue`/`useClass`/`useFactory`（怎么造）→ 消费端 `@Inject(令牌)`（怎么拿）。字符串令牌建议统一常量化（`export const CONFIG = 'CONFIG'`）防止拼错；Symbol 天然不冲突，适合库代码。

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
