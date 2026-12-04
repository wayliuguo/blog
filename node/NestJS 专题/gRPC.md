# gRPC

- **定位**：同步 RPC 传输器中约束最强的一个——接口先写进 `.proto`，两端按契约实现，跨语言共用同一份定义。
- **本工程落点**：库存域归 `nest-inventory-service`；订单服务经 gRPC 预占 / 释放库存，网关经 gRPC 查库存，两边都不直连 `nest_inventory` 库。
- 选型位置见 [微服务](./微服务.md) 的传输层，最小落地形态见 [TCP](./TCP.md)。

## proto 契约

> 摘自 `./code/NestJS 专题/nest-inventory-service/src/modules/inventory/inventory.proto`

```proto
syntax = "proto3";

package inventory;

// 库存域契约：商品与库存归 nest-inventory-service 所有
// 订单服务只能经这几个 rpc 访问库存，不能直连它的表
// 注意：proto-loader 默认把字段转成驼峰，TS 侧收发一律是 camelCase
service InventoryService {
  rpc GetStock (GetStockRequest) returns (GetStockResponse);
  rpc ReserveStock (ReserveStockRequest) returns (ReserveStockResponse);
  rpc ReleaseStock (ReleaseStockRequest) returns (ReleaseStockResponse);
  rpc ListLowStock (ListLowStockRequest) returns (ListLowStockResponse);
}

message ReserveStockRequest {
  int32 product_id = 1;
  int32 quantity = 2;
}

// 契约里不抛错误分支：失败用 ok=false + reason + http_status 表达
// 因为 gRPC 异常传不回 HTTP 语义（详见本篇的错误模型一节）
message ReserveStockResponse {
  bool ok = 1;
  string reason = 2;
  int32 http_status = 3;
  int32 stock = 4;
  string price = 5;
  string name = 6;
}
```

（`GetStock` / `ReleaseStock` / `ListLowStock` 的 message 略，见文件。）

| 语法 | 作用 |
| --- | --- |
| `service` | 可调用的方法集合 |
| `message` | 强类型请求 / 响应结构 |
| 字段号 | 二进制序列化编号，定了就不能改 |

proto 文件本身就是跨团队文档：「库存能被怎么改、返回什么」全在契约里。`ReserveStockResponse` 用 `ok` / `reason` / `http_status` 表达失败而不抛 gRPC 错误，原因见本篇末尾的错误模型。

## 服务端：@GrpcMethod

> 摘自 `./code/NestJS 专题/nest-inventory-service/src/modules/inventory/inventory.controller.ts`

```ts
// gRPC 服务端：由 main.ts 里 connectMicroservice(GRPC) 挂载，监听 50051
// 方法名对应 inventory.proto 里的四个 rpc
// 坑：proto-loader 默认把字段名转成驼峰——proto 里写 snake_case，
// TS 侧收发的字段一律是 camelCase（productId），照抄 proto 的 product_id 拿到 undefined
@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @GrpcMethod('InventoryService', 'GetStock')
  getStock(data: { productId: number }) {
    return this.inventory.getStock(data.productId);
  }

  // 预占：契约里不抛错误分支，失败也返回 ok=false + reason + httpStatus，
  // 因为 gRPC 异常不会进入 HTTP 异常过滤器，客户端拿不到统一响应体
  @GrpcMethod('InventoryService', 'ReserveStock')
  reserveStock(data: { productId: number; quantity: number }) {
    return this.inventory.reserve(data.productId, data.quantity);
  }
}
```

- **`@GrpcMethod('InventoryService', 'GetStock')`** 的两个参数对应 proto 里的 service 名与 rpc 名；省略第二个参数时 Nest 按方法名驼峰转帕斯卡自动匹配（`getStock` → `GetStock`），显式写出更不容易错。
- **`@Controller()` 必须有**：与 TCP 的 `@MessagePattern` 一样，微服务处理器借 Controller 元数据登记，漏写装饰器静默失效。
- 服务端的 `connectMicroservice(GRPC)` 与 TCP 并列挂在库存服务入口里（同一个进程两种传输器，都没有 HTTP 端口），见 [TCP](./TCP.md)：`package: 'inventory'` + `protoPath` + `url: '127.0.0.1:50051'`。
- 扣库存的悲观锁事务在 `inventory.service.ts` 里，属于数据库篇的内容。

## 字段命名：proto-loader 的驼峰转换

真实踩坑：proto 里写的是 `product_id`，服务端照抄写成 `data.product_id`。

- 结果：**永远是 `undefined`**；
- `findOneBy({ id: undefined })` 不带条件查库，每次返回第一行；
- 现象：传任何商品 ID 查回来的都是机械键盘，且没有任何报错。

- **根因**：`@grpc/proto-loader` 默认 `keepCase: false`，加载 proto 时把字段名统一转成驼峰，序列化与反序列化都按驼峰走。
- **规范**：proto 文件保持 snake_case（proto 惯例），TS 代码里一律驼峰。
- proto 负责线上格式，驼峰负责 JS 习惯，转换由加载器自动完成。

这个坑的杀伤力在于它不报错：字段 undefined 在 TS 里被类型检查拦不住（proto 生成的类型是 any），查库条件 `undefined` 又是合法调用。症状是「数据永远不对但服务正常」，只能靠对照测试发现。

## 客户端：ClientGrpc.getService

- **最大差异**：gRPC 不支持 `send()`。
- TCP：`send(pattern, data)` 靠字符串 pattern 匹配。
- gRPC：调用必须走 proto 生成的强类型方法——先把 `ClientProxy` 注入成 `ClientGrpc`，再 `getService` 拿类型化服务实例。

先看客户端注册，`transport: Transport.GRPC` 的关键是 `package`、`protoPath`、`url` 三件套：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/micro-clients/micro-clients.module.ts`

```ts
      {
        name: 'INVENTORY_CLIENT',
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            package: 'inventory',
            // 契约文件在服务端与各客户端各存一份：真实工程用独立 proto 仓库或代码生成统一分发
            protoPath: join(__dirname, '../../clients/inventory.proto'),
            url:
              config.get<string>('micro.inventoryGrpcUrl') ??
              '127.0.0.1:50051',
          },
        }),
      },
```

调用侧（网关转发层）：

> 摘自 `./code/NestJS 专题/nest-gateway/src/modules/orders/orders.controller.ts`

```ts
// 对应 inventory.proto 里 service InventoryService 的客户端类型
// 字段一律驼峰：proto-loader 会把 proto 的 snake_case 转成 camelCase
interface InventoryGrpcService {
  getStock(data: { productId: number }): Observable<{
    productId: number;
    name: string;
    stock: number;
  }>;
}

@Controller('orders')
export class OrdersProxyController {
  constructor(
    @Inject('ORDER_CLIENT') private readonly orders: ClientProxy,
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
    private readonly wsGateway: OrdersGateway,
  ) {}

  // gRPC 演示：网关直接调库存服务（gRPC 只能用 ClientGrpc，不支持 send）
  @Get('inventory/:productId')
  inventory(@Param('productId', ParseIntPipe) productId: number) {
    const svc =
      this.inventoryClient.getService<InventoryGrpcService>('InventoryService');
    return toHttp(svc.getStock({ productId }));
  }
}
```

订单服务也是 gRPC 客户端，只是它调的是 `ReserveStock` / `ReleaseStock`，并且用 `firstValueFrom` 把 Observable 拉成 Promise 好放进事务流程：

> 摘自 `./code/NestJS 专题/nest-order-service/src/modules/orders/orders.service.ts`

```ts
      const stock = await firstValueFrom(
        this.inventory.reserveStock({
          productId: dto.productId,
          quantity: dto.quantity,
        }),
      );
      // 契约里不抛 gRPC 异常，用 ok/reason/httpStatus 表达失败，网关侧才能还原语义
      if (!stock.ok)
        throw new BizError(stock.httpStatus || 409, stock.reason);
```

- `getService<T>('InventoryService')` 传入 proto 里的 service 名，返回的实例方法名与 proto 的 rpc 方法**驼峰对应**（`GetStock` → `getStock`）。
- `InventoryGrpcService` 接口手写——proto 到 TS 的类型本项目没有走代码生成（protoc 插件），小规模接口手写更快，接口多了再上代码生成。手写时字段名必须按驼峰写（坑一）。
- 注入令牌 `'INVENTORY_CLIENT'` 的 `transport: Transport.GRPC` 配置在上面 `MicroClientsModule` 摘录里。

用错调用方式的后果：对 gRPC 客户端调 `send()`，运行时直接 500 `Internal server error`——报错完全不指向根因，记住「gRPC 只能 getService」。

验证：

```bash
curl http://localhost:3001/orders/inventory/1
```

```
{"code":0,"data":{"productId":1,"name":"机械键盘","stock":0},"message":"success"}
```

```bash
curl http://localhost:3001/orders/inventory/2
```

```
{"code":0,"data":{"productId":2,"name":"无线鼠标","stock":114},"message":"success"}
```

调用链：

```
GET /orders/inventory/:id
  → getService('InventoryService').getStock({ productId })
  → gRPC :50051 → @GrpcMethod 查库
  → { productId, name, stock }
```

返回字段是驼峰的 `productId`：响应是客户端解出来的 JS 对象，同样经过 proto-loader 的驼峰转换。

## 错误模型：gRPC 异常不进 HTTP 异常过滤器

- 服务端直接抛 `HttpException`，客户端拿不到：`NotFoundException` 变成 status `UNKNOWN`，`Observable` 以错误收尾，网关兜成 500/502，message 全丢。
- **HTTP 异常过滤器包不到 gRPC 传输层**。
- gRPC 有自己的错误模型：`NOT_FOUND` / `UNKNOWN` / `INVALID_ARGUMENT` 等 status code，与 HTTP 状态码不是一套东西。

应对方式按成本递增：

1. **契约里避免错误分支**（本工程采用）：查不到就返回一个约定的空结构，客户端判值。`GetStock` 对不存在的商品返回 `stock: -1`：

```bash
curl http://localhost:3001/orders/inventory/999
```

```
{"code":0,"data":{"productId":999,"name":"","stock":-1},"message":"success"}
```

   写操作同理：`ReserveStock` 失败不抛错，返回 `ok=false` + `reason` + `http_status`，订单服务把 `http_status` 转成 `BizError` 抛回网关，HTTP 语义才得以还原：

```bash
curl -X POST -H "Content-Type: application/json" -d "{\"userName\":\"王五\",\"productId\":1,\"quantity\":1}" http://localhost:3001/orders
```

```
{"code":409,"message":"库存不足：剩余 0 件","timestamp":"2026-12-04T04:07:31.592Z","path":"/orders"}
```

2. 服务端 catch 后抛 `RpcException` 带 gRPC status，客户端从错误 metadata 里取信息；
3. 查询类接口干脆不走 gRPC，改用 TCP（TCP 侧的同类问题与解法见 [TCP](./TCP.md) 的「异常回传」）。

## 适用边界

| 场景 | 结论 |
| --- | --- |
| 跨语言、接口稳定、性能敏感的内部调用 | 适合 |
| 浏览器直连 | 不适合（要加 grpc-web 代理） |
| 接口频繁变动 | 不适合（改 proto 要两端同步） |

与 TCP 的取舍见 [微服务](./微服务.md) 的传输层选型：全是 NestJS 内部、只要个 RPC 就选 [TCP](./TCP.md)；有跨语言或强契约需求再上 gRPC。
