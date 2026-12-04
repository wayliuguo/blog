import { RpcException } from '@nestjs/microservices';

// 微服务内部不抛 HTTP 异常：TCP 传输器会把 HttpException 压成 "Internal server error"，
// 状态码和消息全丢。统一抛 RpcException({ status, message })，由网关还原成同语义的 HTTP 响应
export class BizError extends RpcException {
  constructor(status: number, message: string) {
    super({ status, message });
  }
}
