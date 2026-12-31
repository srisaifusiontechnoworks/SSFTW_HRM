import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import type { NotificationOutbox } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeavesService } from './leaves.service.js';

export interface NotificationDispatchPayload {
  outboxId?: string;
  recipientUserId: string;
  eventType: string;
  payload: unknown;
  idempotencyKey: string;
}

export interface INotificationProvider {
  send(event: NotificationDispatchPayload): Promise<void>;
}

@Injectable()
export class NoopNotificationProvider implements INotificationProvider {
  async send(_event: NotificationDispatchPayload): Promise<void> {
    // No external notification provider configured yet.
  }
}

@Injectable()
export class LeaveNotificationOutboxService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(LeaveNotificationOutboxService.name);
  private readonly maxAttempts = 5;
  private isRunning = false;
  private isShuttingDown = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject('NOTIFICATION_PROVIDER')
    private readonly provider: INotificationProvider = new NoopNotificationProvider(),
    @Optional()
    private readonly schedulerRegistry?: SchedulerRegistry,
    @Optional()
    @Inject(forwardRef(() => LeavesService))
    private readonly leavesService?: LeavesService,
  ) {}

  getIntervalMs(): number {
    const raw = Number(process.env.OUTBOX_POLL_INTERVAL_MS ?? 10000);
    if (!Number.isFinite(raw) || raw < 1000) {
      return 10000;
    }
    return Math.floor(raw);
  }

  onModuleInit() {
    if (!this.schedulerRegistry) return;
    const intervalMs = this.getIntervalMs();
    const interval = setInterval(() => {
      void this.handleScheduledTick();
    }, intervalMs);
    this.schedulerRegistry.addInterval('leave-notification-outbox', interval);
  }

  onModuleDestroy() {
    this.isShuttingDown = true;
    if (this.schedulerRegistry?.doesExist('interval', 'leave-notification-outbox')) {
      this.schedulerRegistry.deleteInterval('leave-notification-outbox');
    }
  }

  async handleScheduledTick() {
    if (this.isShuttingDown || this.isRunning) {
      return;
    }
    this.isRunning = true;
    try {
      await this.processPendingBatch();
    } catch (err) {
      this.logger.error(
        'Outbox scheduler tick failed',
        err instanceof Error ? err.stack : String(err),
      );
    } finally {
      this.isRunning = false;
    }
  }

  async processPendingBatch(batchSize = 20) {
    const claimed = await this.prisma.$transaction(async (tx) => {
      return tx.$queryRaw<NotificationOutbox[]>`
        WITH claimed AS (
          SELECT "id" FROM "NotificationOutbox"
          WHERE "status" = 'PENDING' AND "nextAttemptAt" <= NOW()
          ORDER BY "createdAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${batchSize}
        )
        UPDATE "NotificationOutbox" AS o
        SET "nextAttemptAt" = NOW() + INTERVAL '5 minutes'
        FROM claimed
        WHERE o."id" = claimed."id"
        RETURNING o.*
      `;
    });

    const results: Array<{ id: string; status: 'SENT' | 'RETRY' | 'FAILED' }> = [];

    for (const item of claimed) {
      const nextAttempt = item.attemptCount + 1;
      try {
        const rawPayload = (item.payload ?? {}) as Record<string, unknown>;
        if (item.eventType === 'LEAVE_ATTENDANCE_RECALCULATION') {
          const empId = String(rawPayload.employeeId ?? '');
          const dateIso = String(rawPayload.dateIso ?? '');
          const actorId =
            typeof rawPayload.actorUserId === 'string'
              ? rawPayload.actorUserId
              : null;
          if (empId && dateIso && this.leavesService) {
            await this.leavesService.recalculateForAttendanceDate(
              empId,
              new Date(`${dateIso}T00:00:00.000Z`),
              actorId,
            );
          }
          await this.prisma.notificationOutbox.update({
            where: { id: item.id },
            data: {
              status: 'SENT',
              attemptCount: nextAttempt,
              processedAt: new Date(),
              lastError: null,
            },
          });
          results.push({ id: item.id, status: 'SENT' });
          continue;
        }
        const leaveRequestId =
          typeof rawPayload.leaveRequestId === 'string'
            ? rawPayload.leaveRequestId
            : '';
        const targetUrl = leaveRequestId
          ? `/leaves/requests/${leaveRequestId}`
          : '/leaves/requests';

        if (this.prisma.inAppNotification) {
          await this.prisma.inAppNotification.upsert({
            where: {
              outboxId_userId: {
                outboxId: item.id,
                userId: item.recipientUserId,
              },
            },
            update: {},
            create: {
              userId: item.recipientUserId,
              outboxId: item.id,
              eventType: item.eventType,
              title: 'Leave Request Notification',
              body: 'A leave request requires your attention.',
              targetUrl,
            },
          });
        }

        await this.provider.send({
          outboxId: item.id,
          recipientUserId: item.recipientUserId,
          eventType: item.eventType,
          payload: item.payload,
          idempotencyKey: item.idempotencyKey,
        });

        await this.prisma.notificationOutbox.update({
          where: { id: item.id },
          data: {
            status: 'SENT',
            attemptCount: nextAttempt,
            processedAt: new Date(),
            lastError: null,
          },
        });
        results.push({ id: item.id, status: 'SENT' });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const isFinalFailure = nextAttempt >= this.maxAttempts;
        const backoffMs = Math.pow(2, nextAttempt) * 1000;

        await this.prisma.notificationOutbox.update({
          where: { id: item.id },
          data: {
            status: isFinalFailure ? 'FAILED' : 'PENDING',
            attemptCount: nextAttempt,
            lastError: message,
            nextAttemptAt: new Date(Date.now() + backoffMs),
          },
        });
        results.push({
          id: item.id,
          status: isFinalFailure ? 'FAILED' : 'RETRY',
        });
      }
    }

    return results;
  }
}
