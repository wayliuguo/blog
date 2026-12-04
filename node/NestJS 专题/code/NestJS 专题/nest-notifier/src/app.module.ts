import { Module } from '@nestjs/common';
import { NotificationsController } from './modules/notifications/notifications.controller';

// 独立通知微服务：整个应用只做一件事——消费 order.paid 事件
@Module({
  controllers: [NotificationsController],
})
export class AppModule {}
