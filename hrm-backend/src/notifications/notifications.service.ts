import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SubscribePushDto } from './dto/subscribe-push.dto.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  getVapidPublicKey() {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY ?? null,
    };
  }

  async subscribePush(userId: string, dto: SubscribePushDto) {
    return this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      update: {
        userId,
        p256dh: dto.p256dh,
        auth: dto.auth,
        userAgent: dto.userAgent ?? null,
        isActive: true,
      },
      create: {
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.p256dh,
        auth: dto.auth,
        userAgent: dto.userAgent ?? null,
        isActive: true,
      },
      select: {
        id: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async deactivatePush(userId: string, endpoint: string) {
    const result = await this.prisma.pushSubscription.updateMany({
      where: { userId, endpoint, isActive: true },
      data: { isActive: false },
    });
    return { deactivated: result.count };
  }

  async getInAppNotifications(
    userId: string,
    page = 1,
    limit = 20,
    unreadOnly = false,
  ) {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid pagination parameters');
    }

    const where = {
      userId,
      ...(unreadOnly ? { isRead: false } : {}),
    };
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.inAppNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.inAppNotification.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async markAsRead(userId: string, id: string) {
    const notification = await this.prisma.inAppNotification.findUnique({
      where: { id },
    });
    if (!notification || notification.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }
    return this.prisma.inAppNotification.update({
      where: { id },
      data: { isRead: true },
    });
  }
}
