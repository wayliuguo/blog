# TCP

- **定位**：NestJS 内置传输器，零额外依赖。
- **最小闭环**：一个 pattern、一次 `send`、一个回包。
- 通信模型、传输器选型与网关架构见 [微服务](./微服务.md)。

## 依赖

```bash
pnpm add @nestjs/microservices
```

TCP 装完即可用。RabbitMQ 的服务端还要额外装 `amqp-connection-manager`（只装 `amqplib` 会在启动时抛模块缺失）——「换传输器要重配依赖」的第一个具体例子。

## 三种入口形态

| 形态 | 入口 | HTTP 端口 | 本工程 |
| --- | --- | --- | --- |
| 纯微服务 | `NestFactory.create` + `connectMicroservice`，不调 `listen()` | 无 | `nest-order-service`（TCP :4001） |
| 纯消费端 | `NestFactory.createMicroservice` | 无 | `nest-notifier`（RMQ） |
| 混合应用 | `NestFactory.create` + `connectMicroservice` + `listen()` | 有 | 无：网关只有 HTTP |

三者的消息契约完全一致：同一个 `AppModule`、同一套 `@MessagePattern` / `@EventPattern`，差别只在入口挂什么。

### 纯微服务：不 listen()

> 摘自 `./code/NestJS 专题/nest-order-service/src/main.ts`（运行：`pnpm start`）

```ts
  // 纯微服务：create 之后不调用 listen()，本进程不监听任何 HTTP 端口，只收发消息
  // 参数校验留在网关边界，这里不再挂 ValidationPipe
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.enableShutdownHooks();

  // 不调用 listen() 就必须显式 init()：生命周期钩子（onApplicationBootstrap）在 init 里触发，
  // @nestjs/schedule 的任务注册挂在这个钩子上，漏了它 Cron / Interval / Timeout 一个都不会跑
  await app.init();

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { port: config.get<number>('micro.tcpPort') ?? 4001 },
  });
  await app.startAllMicroservices();
```

`await app.init()` 是踩出来的：

- 漏掉它：服务照常启动、消息照常收发，但定时任务一个都不跑，`GET /schedule/last-runs` 一直返回 `{}`。
- 原因：`onApplicationBootstrap` 由 `init()` 触发；`listen()` 内部会调它，纯微服务没人调，只能自己补。

启动日志：

```
nest-order-service: TCP :4001 | DB nest_orders | 库存经 gRPC 调 nest-inventory-service | order.paid → RabbitMQ
```

### 一个进程挂多个传输器

同一个服务可以按调用方的需要提供多种传输器。库存服务对网关暴露 TCP（商品 CRUD），对订单服务暴露 gRPC（库存预占）：

> 摘自 `./code/NestJS 专题/nest-inventory-service/src/main.ts`（运行：`pnpm start`）

```ts
  // TCP：对网关提供 products 的 CRUD 查询（pattern 形式）
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: { port: config.get<number>('micro.tcpPort') ?? 50052 },
  });

  // gRPC：对订单服务提供库存预占 / 释放 / 低库存清单（契约形式）
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      package: 'inventory',
      protoPath: join(__dirname, 'modules/inventory/inventory.proto'),
      url: config.get<string>('micro.grpcUrl') ?? '127.0.0.1:50051',
    },
  });

  await app.startAllMicroservices();
```

`connectMicroservice` 可以调多次，`startAllMicroservices` 一次全部启动。仍然没有 HTTP 端口——挂几个传输器与对外提供 API 是两件事。

### 纯消费端：createMicroservice

> 摘自 `./code/NestJS 专题/nest-notifier/src/main.ts`（运行：`pnpm start:dev`）

```ts
async function bootstrap() {
    // 独立微服务：不走 NestFactory.create（不挂 HTTP），直接 createMicroservice 只监听消息
    const app = await NestFactory.createMicroservice<MicroserviceOptions>(
        AppModule,
        {
            transport: Transport.RMQ,
            options: {
                urls: [process.env.RMQ_URL ?? 'amqp://127.0.0.1:5673'],
                queue: process.env.RMQ_QUEUE ?? 'orders-queue',
                queueOptions: { durable: false },
                noAck: false,
            },
        },
    );
    await app.listen();
}
```

`createMicroservice` 只收消息，`app.listen()` 就是「开始消费」。跨进程闭环在 [RabbitMQ](./RabbitMQ.md) 篇。

## 消息路由：pattern

pattern 是随消息一起过网的路由键，取代 HTTP 的 URL。可以是字符串，也可以是一层对象（`{ cmd: 'sum' }`），对象嵌套上限 5 层、20 个键——它只是路由标识，不承担 REST 那样的资源语义。

处理端（订单服务）：

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/stats/stats.controller.ts`

```ts
// TCP 微服务处理端：由 main.ts 里 connectMicroservice(TCP) 挂载，监听 4001
@Controller()
export class StatsController {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
  ) {}

  // 对应 HTTP 层 statsClient.send('stats.orders', {})：请求-响应模式
  @MessagePattern('stats.orders')
  handleStats(): Promise<{ status: number; count: number }[]> {
    return this.ordersRepo
      .createQueryBuilder('o')
      .select('o.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('o.status')
      .getRawMany<{ status: number; count: number }>();
  }
}
```

`@Controller()` 不能省：消息处理器借 Controller 的元数据收集机制登记，漏写装饰器**静默失效**——不报错、不执行，客户端一直等到超时。

调用端（网关）：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/orders/orders.controller.ts`

```ts
  @Get('stats')
  stats() {
    return toHttp(this.orders.send('stats.orders', {}));
  }
```

`send` 返回 `Observable`（惰性，订阅才发），HTTP 层订阅后把结果写进响应体；处理端返回 Promise 同样支持。`toHttp` 是网关的错误还原包装，见下文「异常回传」。

验证：

```bash
curl http://localhost:3001/orders/stats
curl http://localhost:3001/products
```

```
{"code":0,"data":[{"status":2,"count":"2"},{"status":3,"count":"3"},{"status":1,"count":"1"},{"status":0,"count":"1"}],"message":"success"}
{"code":0,"data":[{"id":1,"name":"机械键盘","price":"299.00","stock":0,"createdAt":"2026-12-03T20:09:27.000Z"},{"id":2,"name":"无线鼠标","price":"99.50","stock":114,"createdAt":"2026-12-03T20:09:27.000Z"},{"id":3,"name":"显示器支架","price":"159.00","stock":45,"createdAt":"2026-12-03T20:09:27.000Z"}],"message":"success"}
```

调用链：

```
GET /orders/stats（网关 HTTP :3001）
  → send('stats.orders') → TCP :4001
  → 订单服务 @MessagePattern 查 nest_orders → 原路回包
```

`GET /products` 同理，落到库存服务 TCP :50052。统计 SQL 与商品数据都在**别的进程、别的库**里，网关只剩一行 `send`。

## 客户端注册：ClientsModule

网关把全部下游地址收在一个全局模块里：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/micro-clients/micro-clients.module.ts`

```ts
// 网关的下游客户端清单：TCP 连两个业务服务，gRPC 连库存服务
// registerAsync 的每个条目单独给 useFactory/inject，地址全部来自 ConfigService
// @Global 后任何模块直接 @Inject('ORDER_CLIENT') 使用，不用逐个 import
@Global()
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'ORDER_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: { port: config.get<number>('micro.orderTcpPort') ?? 4001 },
        }),
      },
      {
        name: 'PRODUCT_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            port: config.get<number>('micro.productTcpPort') ?? 50052,
          },
        }),
      },
      // ... INVENTORY_CLIENT（gRPC）见 gRPC 篇
    ]),
  ],
  exports: [ClientsModule],
})
export class MicroClientsModule {}
```

四个要点：

- `transport` + `options` 决定连谁，`name` 决定注入令牌（`@Inject('ORDER_CLIENT')`），两者解耦；
- 连接惰性建立：首次 `send` / `emit` 才连，断开自动重连（NestJS v3 起）；
- 静态配置用 `register`，配置来自 ConfigService 用 `registerAsync`；
- `registerAsync` 传数组时，**每个条目各自带 `useFactory` 与 `inject`**，不能在外层写一次 `inject` 再返回数组（TS 直接报 `TS2353`）。

下游服务自己也会有客户端：订单服务要调库存（gRPC）、要发事件（RMQ），见 `nest-order-service/src/modules/clients/clients.module.ts`。客户端不是网关专属，谁调用谁注册。

`send` 与 `emit` 的分工：

| | `send` + `@MessagePattern` | `emit` + `@EventPattern` |
| --- | --- | --- |
| 语义 | RPC 调用，等结果 | 事件广播，发完不管 |
| 传输器 | TCP / gRPC / RMQ / NATS | RMQ / Kafka / NATS / Redis |
| 耦合 | 调用方知道谁在处理 | 发布方不知道谁消费 |
| 本工程 | 网关 → 订单 / 商品服务 | 订单服务 → RabbitMQ `order.paid` |

## 两个跨传输器的行为

**异常回传：HTTP 异常过不了 RPC 边界。**

- 处理端直接抛 `HttpException` / `NotFoundException`；
- TCP 传输器压成一句 `Internal server error`，状态码与消息全丢；
- 网关只能兜成 502：

```
{"code":502,"message":"Internal server error","timestamp":"2026-12-04T03:38:37.139Z","path":"/products"}
```

做法是服务内部抛 `RpcException`，把状态码放进 payload：

> 摘自 `./code/NestJS 专题/nest-order-service/src/common/biz-error.ts`

```ts
// 微服务内部不抛 HTTP 异常：TCP 传输器会把 HttpException 压成 "Internal server error"，
// 状态码和消息全丢。统一抛 RpcException({ status, message })，由网关还原成同语义的 HTTP 响应
export class BizError extends RpcException {
  constructor(status: number, message: string) {
    super({ status, message });
  }
}
```

网关侧把 payload 还原成同 status / message 的 `HttpException`，交给全局异常过滤器输出：

> 摘自 `./code/NestJS 专题/nest-gateway/src/common/rpc-errors.ts`

```ts
// 认不出来的错误（下游没起、连接被拒）统一按 502 Bad Gateway 返回
export function toHttp<T>(source: Observable<T>): Observable<T> {
  return source.pipe(
    catchError((err: unknown) => throwError(() => normalize(err))),
  );
}
```

验证（下游的 404 / 409 原样透到 HTTP 层）：

```bash
curl http://localhost:3001/products/999
curl -X POST http://localhost:3001/orders/1/pay
```

```
{"code":404,"message":"商品 999 不存在","timestamp":"2026-12-04T03:46:11.308Z","path":"/products/999"}
{"code":409,"message":"订单 1 当前状态不可支付","timestamp":"2026-12-04T03:47:46.756Z","path":"/orders/1/pay"}
```

**序列化**：TCP 消息过网是 JSON，class 实例到对端变成 plain object，`Date` 变 ISO 字符串，`Map` / `Set` 变 `{}`。跨服务边界别指望类型还在，处理端要重新校验。

## 适用边界

- **适合**：框架内部拆分、pattern 数量少、无跨语言需求。
- **没有**：接口契约（pattern 是裸字符串，改了对端不知道）、认证、流量治理。
- 跨语言或接口稳定 → [gRPC](./gRPC.md)；不要结果的通知类消息 → [RabbitMQ](./RabbitMQ.md)。
