import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  // 根路由只报网关自身状态与下游拓扑，不探测下游：探活交给专门的健康检查端点
  @Get()
  index() {
    return {
      app: 'nest-gateway',
      ts: new Date().toISOString(),
      downstream: {
        orders: 'tcp://127.0.0.1:4001',
        products: 'tcp://127.0.0.1:50052',
        inventory: 'grpc://127.0.0.1:50051',
      },
    };
  }
}
