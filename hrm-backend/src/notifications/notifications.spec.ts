import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';
import { NotificationsService } from './notifications.service.js';
import { WebPushNotificationProvider } from './web-push.provider.js';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  generateVAPIDKeys: vi.fn(() => ({
    publicKey: 'mock-pub-key',
    privateKey: 'mock-priv-key',
  })),
  sendNotification: vi.fn(),
}));

describe('Notifications & WebPushNotificationProvider', () => {
  it('returns cleanly when VAPID keys are not configured', async () => {
    const origPub = process.env.VAPID_PUBLIC_KEY;
    const origPriv = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    try {
      const provider = new WebPushNotificationProvider({} as never);
      expect(provider.isConfigured()).toBe(false);
      await expect(
        provider.send({
          recipientUserId: 'ceo-1',
          eventType: 'LEAVE_REQUEST_SUBMITTED',
          payload: { leaveRequestId: 'lr-1' },
          idempotencyKey: 'k1',
        }),
      ).resolves.toBeUndefined();
    } finally {
      if (origPub !== undefined) process.env.VAPID_PUBLIC_KEY = origPub;
      if (origPriv !== undefined) process.env.VAPID_PRIVATE_KEY = origPriv;
    }
  });

  it('skips already-SENT devices, marks 410 as EXPIRED, and throws on 500 transient failure', async () => {
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:test@example.com';

    const prisma = {
      pushSubscription: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'sub-sent', endpoint: 'https://e1', p256dh: 'p1', auth: 'a1' },
          { id: 'sub-exp', endpoint: 'https://e2', p256dh: 'p2', auth: 'a2' },
          { id: 'sub-500', endpoint: 'https://e3', p256dh: 'p3', auth: 'a3' },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      pushDeliveryAttempt: {
        findMany: vi.fn().mockResolvedValue([{ subscriptionId: 'sub-sent' }]),
        upsert: vi.fn().mockResolvedValue({}),
      },
    };

    const sendSpy = vi
      .mocked(webpush.sendNotification)
      .mockRejectedValueOnce({ statusCode: 410, message: 'Gone' })
      .mockRejectedValueOnce({ statusCode: 503, message: 'Service Unavailable' });

    const provider = new WebPushNotificationProvider(prisma as never);
    await expect(
      provider.send({
        outboxId: 'out-1',
        recipientUserId: 'ceo-1',
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        payload: { leaveRequestId: 'lr-1' },
        idempotencyKey: 'k1',
      }),
    ).rejects.toThrow('Transient web-push delivery failure');

    expect(sendSpy).toHaveBeenCalledTimes(2); // sub-sent was skipped
    expect(prisma.pushSubscription.update).toHaveBeenCalledWith({
      where: { id: 'sub-exp' },
      data: { isActive: false },
    });

    sendSpy.mockRestore();
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('enforces ownership on markAsRead', async () => {
    const prisma = {
      inAppNotification: {
        findUnique: vi.fn().mockResolvedValue({ id: 'n-1', userId: 'other-user' }),
      },
    };
    const service = new NotificationsService(prisma as never);
    await expect(service.markAsRead('ceo-1', 'n-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('handles invalid VAPID keys safely without crashing startup', async () => {
    process.env.VAPID_PUBLIC_KEY = 'bad-pub';
    process.env.VAPID_PRIVATE_KEY = 'bad-priv';
    vi.mocked(webpush.setVapidDetails).mockImplementationOnce(() => {
      throw new Error('Vapid public key must be 65 bytes');
    });

    const provider = new WebPushNotificationProvider({} as never);
    expect(provider.isConfigured()).toBe(false);
    await expect(
      provider.send({
        recipientUserId: 'ceo-1',
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        payload: {},
        idempotencyKey: 'k-invalid',
      }),
    ).resolves.toBeUndefined();

    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('treats permanent HTTP 400 error as non-retryable FAILED', async () => {
    process.env.VAPID_PUBLIC_KEY = 'mock-pub';
    process.env.VAPID_PRIVATE_KEY = 'mock-priv';

    const prisma = {
      pushSubscription: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: 'sub-400', endpoint: 'https://e400', p256dh: 'p', auth: 'a' },
          ]),
      },
      pushDeliveryAttempt: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn().mockResolvedValue({}),
      },
    };
    vi.mocked(webpush.sendNotification).mockRejectedValueOnce({
      statusCode: 400,
      message: 'Bad Request',
    });

    const provider = new WebPushNotificationProvider(prisma as never);
    await expect(
      provider.send({
        outboxId: 'out-400',
        recipientUserId: 'ceo-1',
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        payload: {},
        idempotencyKey: 'k-400',
      }),
    ).resolves.toBeUndefined();

    expect(prisma.pushDeliveryAttempt.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: 'FAILED' }),
      }),
    );

    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('returns cleanly when user has no active push subscriptions', async () => {
    process.env.VAPID_PUBLIC_KEY = 'mock-pub';
    process.env.VAPID_PRIVATE_KEY = 'mock-priv';

    const prisma = {
      pushSubscription: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const provider = new WebPushNotificationProvider(prisma as never);
    await expect(
      provider.send({
        outboxId: 'out-empty',
        recipientUserId: 'ceo-1',
        eventType: 'LEAVE_REQUEST_SUBMITTED',
        payload: {},
        idempotencyKey: 'k-empty',
      }),
    ).resolves.toBeUndefined();

    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });
});
