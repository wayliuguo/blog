import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

// 支付结果由网关自己广播：长连接握在网关手里，订单服务只管发领域事件
export interface OrderPaidPayload {
  id: number;
  amount: string;
  paidAt: Date | string;
}

// WebSocket 网关：默认走 socket.io，监听与 HTTP 同端口（3001）
@WebSocketGateway({ cors: { origin: true } })
export class OrdersGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(OrdersGateway.name);

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    this.logger.log(`客户端接入 ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`客户端断开 ${client.id}`);
  }

  // 客户端发 { event: 'order:subscribe', data: { orderId: 1 } } 加入房间
  @SubscribeMessage('order:subscribe')
  subscribe(
    @MessageBody() data: { orderId: number },
    @ConnectedSocket() client: Socket,
  ) {
    const room = `order:${data.orderId}`;
    void client.join(room);
    // Ack 回执：客户端 emit 带回调时收到这条返回值
    return { subscribed: room };
  }

  // 服务端广播：支付成功后推给订阅了这个订单房间的所有客户端
  broadcastOrderPaid(order: OrderPaidPayload) {
    // @WebSocketServer 在首个客户端连接后才会赋值；无人连过时跳过广播
    if (!this.server) {
      this.logger.warn('尚无 WebSocket 客户端连接，跳过 order:paid 广播');
      return;
    }
    this.server.to(`order:${order.id}`).emit('order:paid', {
      orderId: order.id,
      amount: order.amount,
      paidAt: order.paidAt,
    });
    this.logger.log(`订单 ${order.id} 支付成功已广播到房间 order:${order.id}`);
  }
}
