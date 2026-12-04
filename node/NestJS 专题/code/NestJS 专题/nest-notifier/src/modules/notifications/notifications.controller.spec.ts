import { NotificationsController } from './notifications.controller';

describe('NotificationsController', () => {
  it('消费 order.paid 时写一条 Redis 记录并裁剪', async () => {
    const controller = new NotificationsController();
    const redis = (controller as any).redis;
    const lpush = jest.spyOn(redis, 'lpush').mockResolvedValue(1 as never);
    const ltrim = jest.spyOn(redis, 'ltrim').mockResolvedValue('OK' as never);

    await controller.handleOrderPaid({ orderId: 19, userName: 'tester' });

    expect(lpush).toHaveBeenCalledWith(
      'topics:list:notifications',
      expect.stringContaining('订单 19'),
    );
    expect(ltrim).toHaveBeenCalledWith('topics:list:notifications', 0, 19);
    redis.disconnect();
  });
});
