// WebSocket 演示客户端：订阅订单房间 → 收支付广播
// 运行：node test/ws-test.mjs（需先启动应用并完成一笔支付）
import { io } from 'socket.io-client';

const orderId = Number(process.argv[2] ?? 1);
const socket = io('http://localhost:3001');

socket.on('connect', () => {
  console.log(`[client] 已连接 socket.id=${socket.id}`);
  socket.emit('order:subscribe', { orderId }, (ack) => {
    console.log(`[client] 订阅回执(Ack): ${JSON.stringify(ack)}`);
    console.log(
      '[client] 等待 order:paid 广播……（可执行 POST /orders/:id/pay）',
    );
  });
});

socket.on('order:paid', (payload) => {
  console.log(`[client] 收到广播 order:paid: ${JSON.stringify(payload)}`);
  process.exit(0);
});

socket.on('disconnect', () => console.log('[client] 断开连接'));

setTimeout(() => {
  console.log('[client] 30 秒内未收到广播，退出');
  process.exit(1);
}, 30000);
