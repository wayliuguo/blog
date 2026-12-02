import { Module } from '@nestjs/common';
import { NotificationStore } from './notifications.controller';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationStore],
})
export class NotificationsModule {}
