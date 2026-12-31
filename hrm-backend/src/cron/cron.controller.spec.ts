import { UnauthorizedException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InternalCronController } from './cron.controller.js';

describe('InternalCronController', () => {
  const originalSecret = process.env.CRON_SECRET;

  const absenceDetectionMock = {
    handleScheduledDetection: vi.fn().mockResolvedValue(undefined),
  };
  const leaveOutboxMock = {
    handleScheduledTick: vi.fn().mockResolvedValue(undefined),
  };
  const overtimeLifecycleMock = {
    runEodVerificationJob: vi.fn().mockResolvedValue(undefined),
    runPendingReminderAndEscalationJob: vi.fn().mockResolvedValue(undefined),
  };

  const controller = new InternalCronController(
    absenceDetectionMock as any,
    leaveOutboxMock as any,
    overtimeLifecycleMock as any,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'test-cron-secret-123';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it('rejects requests when CRON_SECRET is missing or mismatched', async () => {
    await expect(controller.triggerAbsenceDetection(undefined)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      controller.triggerOvertimeEod('Bearer wrong-secret'),
    ).rejects.toThrow(UnauthorizedException);

    delete process.env.CRON_SECRET;
    await expect(
      controller.triggerLeaveOutbox('Bearer test-cron-secret-123'),
    ).rejects.toThrow(UnauthorizedException);

    expect(absenceDetectionMock.handleScheduledDetection).not.toHaveBeenCalled();
    expect(overtimeLifecycleMock.runEodVerificationJob).not.toHaveBeenCalled();
    expect(leaveOutboxMock.handleScheduledTick).not.toHaveBeenCalled();
  });

  it('executes each scheduled job when authorized', async () => {
    const auth = 'Bearer test-cron-secret-123';

    await expect(controller.triggerAbsenceDetection(auth)).resolves.toEqual({
      ok: true,
      job: 'absence-detection',
    });
    await expect(controller.triggerOvertimeEod(auth)).resolves.toEqual({
      ok: true,
      job: 'overtime-eod',
    });
    await expect(controller.triggerOvertimeReminders(auth)).resolves.toEqual({
      ok: true,
      job: 'overtime-reminders',
    });
    await expect(controller.triggerLeaveOutbox(auth)).resolves.toEqual({
      ok: true,
      job: 'leave-outbox',
    });

    expect(absenceDetectionMock.handleScheduledDetection).toHaveBeenCalledTimes(1);
    expect(overtimeLifecycleMock.runEodVerificationJob).toHaveBeenCalledTimes(1);
    expect(
      overtimeLifecycleMock.runPendingReminderAndEscalationJob,
    ).toHaveBeenCalledTimes(1);
    expect(leaveOutboxMock.handleScheduledTick).toHaveBeenCalledTimes(1);
  });
});
