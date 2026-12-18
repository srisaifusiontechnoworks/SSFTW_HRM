import { Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import type {
  INotificationProvider,
  NotificationDispatchPayload,
} from '../leaves/leave-notification.outbox.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class WebPushNotificationProvider implements INotificationProvider {
  private readonly logger = new Logger(WebPushNotificationProvider.name);
  private readonly configured: boolean;

  constructor(private readonly prisma: PrismaService) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com';

    if (publicKey && privateKey) {
      try {
        webpush.setVapidDetails(subject, publicKey, privateKey);
        this.configured = true;
      } catch (err) {
        this.configured = false;
        this.logger.error(
          `Invalid VAPID configuration; Web Push disabled (${err instanceof Error ? err.message : 'unknown error'})`,
        );
      }
    } else {
      this.configured = false;
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async send(event: NotificationDispatchPayload): Promise<void> {
    if (!this.configured) {
      return; // Safe fallback when VAPID is not configured
    }

    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: { userId: event.recipientUserId, isActive: true },
    });
    if (subscriptions.length === 0) {
      return; // No active subscriptions; do not retry infinitely
    }

    const outboxId = event.outboxId;
    const alreadySentIds = new Set<string>();
    if (outboxId) {
      const sent = await this.prisma.pushDeliveryAttempt.findMany({
        where: { outboxId, status: 'SENT' },
        select: { subscriptionId: true },
      });
      for (const s of sent) alreadySentIds.add(s.subscriptionId);
    }

    const rawPayload = (event.payload ?? {}) as Record<string, unknown>;
    const leaveRequestId =
      typeof rawPayload.leaveRequestId === 'string'
        ? rawPayload.leaveRequestId
        : '';
    const targetUrl = leaveRequestId
      ? `/leaves/requests/${leaveRequestId}`
      : '/leaves/requests';

    const pushBody = JSON.stringify({
      title: 'Leave Request Notification',
      body: 'A leave request requires your attention.',
      targetUrl,
    });

    let hasTransientFailure = false;

    for (const sub of subscriptions) {
      if (alreadySentIds.has(sub.id)) {
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          pushBody,
        );

        if (outboxId) {
          await this.prisma.pushDeliveryAttempt.upsert({
            where: {
              outboxId_subscriptionId: { outboxId, subscriptionId: sub.id },
            },
            update: { status: 'SENT', error: null },
            create: {
              outboxId,
              subscriptionId: sub.id,
              status: 'SENT',
            },
          });
        }
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        const message = err instanceof Error ? err.message : 'Push failed';

        if (statusCode === 404 || statusCode === 410) {
          await this.prisma.pushSubscription.update({
            where: { id: sub.id },
            data: { isActive: false },
          });
          if (outboxId) {
            await this.prisma.pushDeliveryAttempt.upsert({
              where: {
                outboxId_subscriptionId: { outboxId, subscriptionId: sub.id },
              },
              update: { status: 'EXPIRED', error: message },
              create: {
                outboxId,
                subscriptionId: sub.id,
                status: 'EXPIRED',
                error: message,
              },
            });
          }
        } else {
          const isPermanentClientError =
            statusCode >= 400 && statusCode < 500;
          if (!isPermanentClientError) {
            hasTransientFailure = true;
          }
          if (outboxId) {
            await this.prisma.pushDeliveryAttempt.upsert({
              where: {
                outboxId_subscriptionId: { outboxId, subscriptionId: sub.id },
              },
              update: { status: 'FAILED', error: message },
              create: {
                outboxId,
                subscriptionId: sub.id,
                status: 'FAILED',
                error: message,
              },
            });
          }
          this.logger.warn(`Push delivery failed for subscription ${sub.id}`);
        }
      }
    }

    if (hasTransientFailure) {
      throw new Error('Transient web-push delivery failure');
    }
  }
}
