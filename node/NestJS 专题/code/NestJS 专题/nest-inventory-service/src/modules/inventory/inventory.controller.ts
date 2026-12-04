import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { InventoryService } from './inventory.service';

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

  @GrpcMethod('InventoryService', 'ReleaseStock')
  releaseStock(data: { productId: number; quantity: number }) {
    return this.inventory.release(data.productId, data.quantity);
  }

  @GrpcMethod('InventoryService', 'ListLowStock')
  async listLowStock(data: { threshold: number }) {
    const rows = await this.inventory.lowStock(data.threshold);
    return {
      items: rows.map((r) => ({
        productId: r.id,
        name: r.name,
        stock: r.stock,
      })),
    };
  }
}
