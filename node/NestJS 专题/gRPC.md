# gRPC：proto 契约与强类型调用

gRPC 是微服务传输器里约束最强的一个：接口先写进 `.proto` 契约，两端按契约实现。本工程的库存查询走 gRPC——HTTP 层经 gRPC 客户端调用同进程挂载的 gRPC 服务端。本篇还包含两个真实踩过的坑：**proto-loader 的驼峰转换**与 **gRPC 异常不进 HTTP 过滤器**。

## proto 契约

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/inventory/inventory.proto`

```proto
syntax = "proto3";

package inventory;

// 商品库存查询：HTTP 层经 gRPC 客户端调用本进程的 gRPC 服务端（混合应用自调自）
// 注意：proto-loader 默认把字段转成驼峰，TS 侧收发是 productId / product_id 的驼峰形式
service InventoryService {
  rpc GetStock (GetStockRequest) returns (GetStockResponse);
}

message GetStockRequest {
  int32 product_id = 1;
}

message GetStockResponse {
  int32 product_id = 1;
  string name = 2;
  int32 stock = 3;
}
```

proto3 语法要点：`service` 块定义可调用的方法集合；`message` 是强类型的请求/响应结构，字段后面的数字是二进制序列化的字段编号（定了就不能改）。proto 文件本身就是跨团队文档——「库存查询能查什么、返回什么」全在这 18 行里。

## 服务端：@GrpcMethod

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/inventory/inventory.controller.ts`

```ts
import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';

// gRPC 服务端：由 main.ts 里 connectMicroservice(GRPC) 挂载，监听 50051
// 方法名对应 inventory.proto 里的 rpc GetStock
// 坑：proto-loader 默认把字段名转成驼峰——proto 里写 snake_case，
// TS 侧收发的字段一律是 camelCase（productId），照抄 proto 的 product_id 拿到 undefined
@Controller()
export class InventoryController {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  @GrpcMethod('InventoryService', 'GetStock')
  async getStock(data: { productId: number }): Promise<{
    productId: number;
    name: string;
    stock: number;
  }> {
    const product = await this.products.findOneBy({ id: data.productId });
    if (!product) throw new NotFoundException(`商品 ${data.productId} 不存在`);
    return { productId: product.id, name: product.name, stock: product.stock };
  }
}
```

- **`@GrpcMethod('InventoryService', 'GetStock')`** 的两个参数对应 proto 里的 service 名与 rpc 名；省略第二个参数时 Nest 按方法名驼峰转帕斯卡自动匹配（`getStock` → `GetStock`），显式写出更不容易错。
- **`@Controller()` 必须有**：与 TCP 的 `@MessagePattern` 一样，微服务处理器借 Controller 元数据登记，漏写装饰器静默失效。`forFeature([Product])` 在 inventory.module 里注册了 Product 实体供注入 Repository。
- `connectMicroservice(GRPC)` 的服务端配置在总纲的 main.ts 摘录里：`package: 'inventory'` + `protoPath` + `url: '127.0.0.1:50051'`。

### 坑一：proto-loader 把字段转成驼峰

这是本工程开发时真实踩到的 bug：proto 里写的是 `product_id`，服务端照抄写成 `data.product_id`——**永远是 `undefined`**，`findOneBy({ id: undefined })` 不带条件查库，每次都返回第一行数据，客户端传什么商品 ID 查回来的都是机械键盘，且没有任何报错。

根因：`@grpc/proto-loader` 默认 `keepCase: false`，加载 proto 时把字段名统一转成**驼峰**，序列化与反序列化都按驼峰字段走。规范做法是：**proto 文件保持 snake_case（proto 惯例），TS 代码里一律驼峰**——proto 负责线上格式，驼峰负责 JS 习惯，转加载器自动做。

这个坑的杀伤力在于它不报错：字段 undefined 在 TS 里被类型检查拦不住（proto 生成的类型是 any），查库条件 `undefined` 又是合法调用。症状是「数据永远不对但服务正常」，只能靠对照测试发现。

## 客户端：ClientGrpc.getService，不能用 send

gRPC 客户端与 TCP 客户端的最大差异：**gRPC 不支持 `send()`**。TCP 的 `send(pattern, data)` 靠字符串 pattern 匹配，gRPC 的调用必须走 proto 生成的强类型方法——所以要先把 `ClientProxy` 注入成 `ClientGrpc`，再 `getService` 拿到类型化的服务实例：

> 摘自 `./code/NestJS 专题/nest-topics/src/modules/orders/orders.controller.ts`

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
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    @Inject('STATS_CLIENT') private readonly statsClient: ClientProxy,
    @Inject('INVENTORY_CLIENT') private readonly inventoryClient: ClientGrpc,
  ) {}

  @Get('inventory/:productId')
  inventory(@Param('productId', ParseIntPipe) productId: number) {
    // gRPC 演示：HTTP 层经 gRPC 客户端调用 GetStock（gRPC 只能用 ClientGrpc，不支持 send）
    const svc =
      this.inventoryClient.getService<InventoryGrpcService>('InventoryService');
    return svc.getStock({ productId });
  }
}
```

- `getService<T>('InventoryService')` 传入 proto 里的 service 名，返回的实例方法名与 proto 的 rpc 方法**驼峰对应**（`GetStock` → `getStock`）。
- `InventoryGrpcService` 接口手写——proto 到 TS 的类型本项目没有走代码生成（protoc 插件），小规模接口手写更快，接口多了再上代码生成。手写时字段名必须按驼峰写（坑一）。
- 注入令牌 `'INVENTORY_CLIENT'` 的 `transport: Transport.GRPC` 配置在微服务篇的 `MicroClientsModule` 里。

用错调用方式的后果：对 gRPC 客户端调 `send()`，运行时直接 500 `Internal server error`——报错完全不指向根因，记住「gRPC 只能 getService」。

## 实测

```bash
curl http://localhost:3001/orders/inventory/1
```

```
{"code":0,"data":{"productId":1,"name":"机械键盘","stock":94},"message":"success"}
```

```bash
curl http://localhost:3001/orders/inventory/2
```

```
{"code":0,"data":{"productId":2,"name":"无线鼠标","stock":191},"message":"success"}
```

链路：`GET /orders/inventory/:id` → `inventoryClient.getService('InventoryService').getStock({productId})` → gRPC :50051 → `@GrpcMethod` 查库 → 返回 `{productId, name, stock}`。返回字段是驼峰的 `productId`——响应是 gRPC 客户端解出来的 JS 对象，同样经过 proto-loader 的驼峰转换。

### 坑二：gRPC 异常不进 HTTP 异常过滤器

查询不存在的商品（999）：

```bash
curl http://localhost:3001/orders/inventory/999
```

```
{"statusCode":500,"message":"Internal server error"}
```

服务端明明抛的是 `NotFoundException`，客户端拿到的却是 500——**HTTP 异常过滤器包不到 gRPC 传输层**。gRPC 的错误模型是 status code（`NOT_FOUND` / `UNKNOWN`…），NestJS 的 `HttpException` 在 gRPC 服务端抛出后变成 gRPC `UNKNOWN` 错误，客户端 `Observable` 以错误收尾，HTTP 层兜底成 500，连具体 message 都丢了。

应对方式按成本递增：

1. **契约里避免错误分支**：查不到时返回 `{productId: 0, name: '', stock: 0}` 空结构，客户端判空——proto RPC 语义简单粗暴，很多团队就选这条；
2. 服务端 catch 后走 `RpcException` 抛 gRPC status，客户端从错误 metadata 里取信息；
3. 查询类接口干脆不走 gRPC，HTTP 直连（本工程的库存查询是演示，保留这个 500 让坑看得见）。

## 三种传输器横向对比

| | TCP | gRPC | RabbitMQ |
| --- | --- | --- | --- |
| 契约 | 字符串 pattern | proto 强类型 | pattern + JSON |
| 跨语言 | NestJS 生态内 | 语言无关 | 语言无关 |
| 模式 | send（请求-响应） | getService（强类型 RPC） | emit / send 都支持 |
| 异常传递 | 原 message 可达 | 变 UNKNOWN，message 丢失 | 变 UNKNOWN，message 丢失 |
| 适用 | NestJS 内部拆分 | 多语言团队、性能敏感 | 事件驱动、解耦 |

选型直觉：团队全是 NestJS 且只是想「逻辑分层」用 TCP 最省事；跨语言或对性能敏感用 gRPC；要事件广播、削峰填谷用 RabbitMQ。
