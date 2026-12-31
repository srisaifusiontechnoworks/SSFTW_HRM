import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { WebPushNotificationProvider } from './web-push.provider.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    WebPushNotificationProvider,
    {
      provide: 'NOTIFICATION_PROVIDER',
      useExisting: WebPushNotificationProvider,
    },
  ],
  exports: [NotificationsService, WebPushNotificationProvider, 'NOTIFICATION_PROVIDER'],
})
export class NotificationsModule {}
