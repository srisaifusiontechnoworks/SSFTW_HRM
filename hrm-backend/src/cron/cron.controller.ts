import * as crypto from 'node:crypto';
import {
  Controller,
  Get,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { LeaveNotificationOutboxService } from '../leaves/leave-notification.outbox.js';
import { UninformedAbsenceDetectionService } from '../leaves/uninformed-absence-detection.service.js';
import { OvertimeLifecycleService } from '../overtime/overtime-lifecycle.service.js';

@Controller('internal/cron')
export class InternalCronController {
  constructor(
    private readonly absenceDetectionService: UninformedAbsenceDetectionService,
    private readonly leaveOutboxService: LeaveNotificationOutboxService,
    private readonly overtimeLifecycleService: OvertimeLifecycleService,
  ) {}

  private assertCronAuthorized(authHeader?: string) {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret || !authHeader) {
      throw new UnauthorizedException('Invalid or missing cron authorization');
    }

    const expected = `Bearer ${secret}`;
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(authHeader, 'utf8');

    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new UnauthorizedException('Invalid or missing cron authorization');
    }
  }

  @Get('absence-detection')
  async triggerAbsenceDetection(
    @Headers('authorization') authHeader?: string,
  ) {
    this.assertCronAuthorized(authHeader);
    await this.absenceDetectionService.handleScheduledDetection();
    return { ok: true, job: 'absence-detection' };
  }

  @Get('overtime-eod')
  async triggerOvertimeEod(@Headers('authorization') authHeader?: string) {
    this.assertCronAuthorized(authHeader);
    await this.overtimeLifecycleService.runEodVerificationJob();
    return { ok: true, job: 'overtime-eod' };
  }

  @Get('overtime-reminders')
  async triggerOvertimeReminders(
    @Headers('authorization') authHeader?: string,
  ) {
    this.assertCronAuthorized(authHeader);
    await this.overtimeLifecycleService.runPendingReminderAndEscalationJob();
    return { ok: true, job: 'overtime-reminders' };
  }

  @Get('leave-outbox')
  async triggerLeaveOutbox(@Headers('authorization') authHeader?: string) {
    this.assertCronAuthorized(authHeader);
    await this.leaveOutboxService.handleScheduledTick();
    return { ok: true, job: 'leave-outbox' };
  }
}
