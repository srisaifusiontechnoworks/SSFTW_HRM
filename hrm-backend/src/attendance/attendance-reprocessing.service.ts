import { Injectable, Optional } from '@nestjs/common';
import { BUSINESS_TIMEZONE } from '../common/ist-time.js';
import { AttendanceStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { CalendarAndLeaveEvaluationService } from './calendar-leave-evaluation.service.js';
import { OvertimeEligibilityService } from './overtime-eligibility.service.js';
import { PunchInterpretationService } from './punch-interpretation.service.js';
import { ShiftResolutionService } from './shift-resolution.service.js';

export interface ReprocessTarget {
  employeeId: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface ReprocessResultItem {
  employeeId: string;
  workDate: string;
  outcome:
    | 'REPROCESSED'
    | 'SKIPPED_MANUAL_CORRECTION'
    | 'SKIPPED_UNRESOLVED'
    | 'FAILED';
  reason?: string;
}

function getIstDateIso(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

@Injectable()
export class AttendanceReprocessingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shiftResolutionService: ShiftResolutionService,
    private readonly punchInterpretationService: PunchInterpretationService,
    private readonly attendanceCalculationService: AttendanceCalculationService,
    @Optional()
    private readonly calendarAndLeaveEvaluationService?: CalendarAndLeaveEvaluationService,
    @Optional()
    private readonly overtimeEligibilityService?: OvertimeEligibilityService,
  ) {}

  private extractGraceMinutes(
    obj: unknown,
  ): number | null {
    const rec = obj as { gracePeriodMinutes?: unknown } | null | undefined;
    if (
      rec &&
      typeof rec.gracePeriodMinutes === 'number' &&
      Number.isInteger(rec.gracePeriodMinutes) &&
      rec.gracePeriodMinutes >= 0 &&
      rec.gracePeriodMinutes <= 240
    ) {
      return rec.gracePeriodMinutes;
    }
    return null;
  }

  private async resolveHistoricalGraceMinutes(referenceTime: Date): Promise<number> {
    if (!this.prisma.auditLog?.findFirst) {
      return 0;
    }

    const atOrBefore = await this.prisma.auditLog.findFirst({
      where: {
        action: 'ATTENDANCE_GRACE_PERIOD_UPDATED',
        resource: 'system_setting',
        targetId: 'ATTENDANCE_COMPANY_GRACE_PERIOD',
        createdAt: { lte: referenceTime },
      },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true },
    });
    if (atOrBefore) {
      const meta = (atOrBefore.metadata as Record<string, unknown> | null) ?? null;
      const val = this.extractGraceMinutes(meta?.newValue);
      if (val !== null) return val;
    }

    const firstAfter = await this.prisma.auditLog.findFirst({
      where: {
        action: 'ATTENDANCE_GRACE_PERIOD_UPDATED',
        resource: 'system_setting',
        targetId: 'ATTENDANCE_COMPANY_GRACE_PERIOD',
        createdAt: { gt: referenceTime },
      },
      orderBy: { createdAt: 'asc' },
      select: { metadata: true },
    });
    if (firstAfter) {
      const meta = (firstAfter.metadata as Record<string, unknown> | null) ?? null;
      const prevVal = this.extractGraceMinutes(meta?.previousValue);
      if (prevVal !== null) return prevVal;
    }

    return 0;
  }

  async reprocessConfirmedAssignments(params: {
    trigger: string;
    actorUserId?: string;
    targets: ReprocessTarget[];
  }) {
    const results: ReprocessResultItem[] = [];
    const seenKeys = new Set<string>();

    for (const target of params.targets) {
      const rangeStart = addDays(new Date(target.effectiveFrom), -1);
      const todayIso = getIstDateIso(new Date());
      const defaultEnd = new Date(`${todayIso}T00:00:00.000Z`);
      const rangeEnd = addDays(
        target.effectiveTo ? new Date(target.effectiveTo) : defaultEnd,
        1,
      );

      const punches = this.prisma.attendancePunch?.findMany
        ? await this.prisma.attendancePunch.findMany({
            where: {
              employeeId: target.employeeId,
              punchTime: {
                gte: rangeStart,
                lte: addDays(rangeEnd, 1),
              },
            },
            orderBy: { punchTime: 'asc' },
          })
        : [];

      const existingAttendances = this.prisma.attendance?.findMany
        ? await this.prisma.attendance.findMany({
            where: {
              employeeId: target.employeeId,
              date: { gte: rangeStart, lte: rangeEnd },
            },
          })
        : [];

      // Group punches by resolved IST workDate (handling overnight spillover)
      const punchesByWorkDate = new Map<
        string,
        {
          punches: Array<{
            id: string;
            punchTimestamp: Date;
            attendanceId?: string;
            punchType?: 'CHECK_IN' | 'CHECK_OUT';
            source?: string;
          }>;
          resolution: Awaited<ReturnType<ShiftResolutionService['resolveForPunch']>>;
        }
      >();

      for (const p of punches) {
        const res = await this.shiftResolutionService.resolveForPunch(
          target.employeeId,
          p.punchTime,
        );
        const workDateIso =
          res.status === 'RESOLVED' && res.workDate
            ? res.workDate.toISOString().slice(0, 10)
            : getIstDateIso(p.punchTime);

        const bucket = punchesByWorkDate.get(workDateIso);
        const punchItem = {
          id: p.id,
          punchTimestamp: p.punchTime,
          attendanceId: p.attendanceId,
          punchType: (p as { punchType?: 'CHECK_IN' | 'CHECK_OUT' }).punchType,
          source: (p as { source?: string }).source,
        };
        if (bucket) {
          bucket.punches.push(punchItem);
        } else {
          punchesByWorkDate.set(workDateIso, {
            punches: [punchItem],
            resolution: res,
          });
        }
      }

      for (const [workDateIso, bucket] of punchesByWorkDate.entries()) {
        const dedupKey = `${target.employeeId}:${workDateIso}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        try {
          const workDate = new Date(`${workDateIso}T00:00:00.000Z`);
          const existingAtt =
            existingAttendances.find(
              (a) => a.date.toISOString().slice(0, 10) === workDateIso,
            ) ?? null;

          // Preserve manually corrected attendance records
          if (existingAtt && this.prisma.auditLog?.findFirst) {
            const manualCorrection = await this.prisma.auditLog.findFirst({
              where: {
                resource: 'attendance',
                targetId: existingAtt.id,
                action: 'ATTENDANCE_CORRECTION',
              },
              select: { id: true },
            });
            if (manualCorrection) {
              results.push({
                employeeId: target.employeeId,
                workDate: workDateIso,
                outcome: 'SKIPPED_MANUAL_CORRECTION',
                reason: 'Manual HR attendance correction preserved',
              });
              if (this.prisma.shiftAuditLog?.create) {
                await this.prisma.shiftAuditLog.create({
                  data: {
                    entityType: 'ATTENDANCE_REPROCESSING',
                    entityId: existingAtt.id,
                    action: 'ATTENDANCE_REPROCESS_SKIPPED',
                    actorUserId: params.actorUserId ?? 'SYSTEM',
                actorRole: 'SYSTEM',
                    effectiveDate: workDate,
                    reason: `${params.trigger}: skipped manual correction`,
                  },
                });
              }
              continue;
            }
          }

          if (bucket.resolution.status !== 'RESOLVED') {
            results.push({
              employeeId: target.employeeId,
              workDate: workDateIso,
              outcome: 'SKIPPED_UNRESOLVED',
              reason: bucket.resolution.reason || bucket.resolution.status,
            });
            continue;
          }

          const isFinalizedRecord =
            Boolean(existingAtt) &&
            !existingAtt?.notes?.includes('SHIFT_NOT_ASSIGNED') &&
            !existingAtt?.notes?.includes('AMBIGUOUS_SHIFT');

          const gracePeriodMinutes = isFinalizedRecord
            ? await this.resolveHistoricalGraceMinutes(
                existingAtt!.createdAt ?? existingAtt!.date,
              )
            : (await this.attendanceCalculationService.getCompanyGracePeriodMinutes?.()) ??
              0;

          const allExplicitManual =
            bucket.punches.length > 0 &&
            bucket.punches.every(
              (p) => p.source === 'MANUAL' && Boolean(p.punchType),
            );

          const interpretation =
            allExplicitManual &&
            typeof this.punchInterpretationService.interpretExplicitManualPunches ===
              'function'
              ? this.punchInterpretationService.interpretExplicitManualPunches(
                  bucket.resolution,
                  bucket.punches.map((p) => ({
                    id: p.id,
                    punchTime: p.punchTimestamp,
                    punchType: p.punchType!,
                  })),
                )
              : this.punchInterpretationService.interpretPunchesForShift(
                  bucket.resolution,
                  bucket.punches,
                  gracePeriodMinutes,
                );
          const calculation = this.attendanceCalculationService.calculate(
            bucket.resolution,
            interpretation,
            gracePeriodMinutes,
          );
          const calendarLeaveEvaluation = this.calendarAndLeaveEvaluationService
            ? await this.calendarAndLeaveEvaluationService.evaluate(
                bucket.resolution,
                calculation,
              )
            : null;
          const overtimeIntegration =
            calendarLeaveEvaluation && this.overtimeEligibilityService
              ? this.overtimeEligibilityService.prepareOvertimeInput(
                  bucket.resolution,
                  calculation,
                  calendarLeaveEvaluation,
                )
              : null;

          const mappedStatus =
            calendarLeaveEvaluation?.effectiveOutcome === 'ON_LEAVE'
              ? AttendanceStatus.ON_LEAVE
              : calculation.status === 'HALF_DAY'
                ? AttendanceStatus.HALF_DAY
                : calculation.lateCheckInMinutes > 0
                  ? AttendanceStatus.LATE
                  : AttendanceStatus.PRESENT;

          const hasAmbiguousSeq =
            interpretation.duplicateOrUnexplainedPunches.length > 0 ||
            interpretation.flags.includes('UNEXPLAINED_INTERMEDIATE_PUNCH');

          const notes = [
            `Reprocessed (${calculation.status})`,
            hasAmbiguousSeq ? '[AMBIGUOUS_PUNCH_SEQUENCE]' : null,
            calculation.exceptions.length
              ? calculation.exceptions.join(', ')
              : null,
          ]
            .filter(Boolean)
            .join(' | ');

          const upserted = await this.prisma.attendance.upsert({
            where: {
              employeeId_date: { employeeId: target.employeeId, date: workDate },
            },
            create: {
              employeeId: target.employeeId,
              date: workDate,
              checkIn: calculation.actualCheckIn
                ? new Date(calculation.actualCheckIn)
                : null,
              checkOut: calculation.actualCheckOut
                ? new Date(calculation.actualCheckOut)
                : null,
              status: mappedStatus,
              notes,
            },
            update: {
              checkIn: calculation.actualCheckIn
                ? new Date(calculation.actualCheckIn)
                : null,
              checkOut: calculation.actualCheckOut
                ? new Date(calculation.actualCheckOut)
                : null,
              status: mappedStatus,
              notes,
            },
          });

          // Reassociate any moved overnight punches to the resolved work-date Attendance record
          const movedPunchIds = bucket.punches
            .filter((p) => p.attendanceId && p.attendanceId !== upserted.id)
            .map((p) => p.id);
          if (movedPunchIds.length > 0 && this.prisma.attendancePunch?.updateMany) {
            await this.prisma.attendancePunch.updateMany({
              where: { id: { in: movedPunchIds } },
              data: { attendanceId: upserted.id },
            });
          }

          if (this.prisma.shiftAuditLog?.create) {
            await this.prisma.shiftAuditLog.create({
              data: {
                entityType: 'ATTENDANCE_REPROCESSING',
                entityId: upserted.id,
                action: 'ATTENDANCE_REPROCESSED',
                actorUserId: params.actorUserId ?? 'SYSTEM',
                actorRole: 'SYSTEM',
                effectiveDate: workDate,
                reason: params.trigger,
                previousValue: existingAtt
                  ? ({
                      status: existingAtt.status,
                      checkIn: existingAtt.checkIn,
                      checkOut: existingAtt.checkOut,
                      notes: existingAtt.notes,
                    } as never)
                  : undefined,
                newValue: {
                  status: upserted.status,
                  checkIn: upserted.checkIn,
                  checkOut: upserted.checkOut,
                  notes: upserted.notes,
                  shiftCode: calculation.shiftCode,
                  calendarOutcome: calendarLeaveEvaluation?.effectiveOutcome ?? null,
                  overtimeEligible: overtimeIntegration?.isOvertimeEligibleInput ?? null,
                } as never,
              },
            });
          }

          results.push({
            employeeId: target.employeeId,
            workDate: workDateIso,
            outcome: 'REPROCESSED',
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          results.push({
            employeeId: target.employeeId,
            workDate: workDateIso,
            outcome: 'FAILED',
            reason: message,
          });
          if (this.prisma.shiftAuditLog?.create) {
            await this.prisma.shiftAuditLog.create({
              data: {
                entityType: 'ATTENDANCE_REPROCESSING',
                entityId: `${target.employeeId}:${workDateIso}`,
                action: 'ATTENDANCE_REPROCESS_FAILED',
                actorUserId: params.actorUserId ?? 'SYSTEM',
                actorRole: 'SYSTEM',
                effectiveDate: new Date(`${workDateIso}T00:00:00.000Z`),
                reason: `${params.trigger}: ${message}`,
              },
            });
          }
        }
      }

      // Fix 5 Option 2: Mark now-empty provisional Attendance records as Cancelled/Removed (audit-logged, retry-safe)
      for (const att of existingAttendances) {
        const attDateIso = att.date.toISOString().slice(0, 10);
        if (punchesByWorkDate.has(attDateIso)) continue;
        if (
          att.status === AttendanceStatus.CANCELLED ||
          att.notes?.includes('[PROVISIONAL_CANCELLED]')
        )
          continue;

        const remainingCount = this.prisma.attendancePunch?.count
          ? await this.prisma.attendancePunch.count({
              where: { attendanceId: att.id },
            })
          : 0;
        if (remainingCount > 0) continue;

        if (this.prisma.auditLog?.findFirst) {
          const manualCorr = await this.prisma.auditLog.findFirst({
            where: {
              resource: 'attendance',
              targetId: att.id,
              action: 'ATTENDANCE_CORRECTION',
            },
            select: { id: true },
          });
          if (manualCorr) continue;
        }

        if (this.prisma.attendance?.update) {
          const cancelledNotes =
            '[PROVISIONAL_CANCELLED] Provisional attendance cancelled/removed — overnight punch reassociated to previous work date.';
          await this.prisma.attendance.update({
            where: { id: att.id },
            data: {
              checkIn: null,
              checkOut: null,
              status: AttendanceStatus.CANCELLED,
              notes: cancelledNotes,
            },
          });
          if (this.prisma.shiftAuditLog?.create) {
            await this.prisma.shiftAuditLog.create({
              data: {
                entityType: 'ATTENDANCE_REPROCESSING',
                entityId: att.id,
                action: 'PROVISIONAL_ATTENDANCE_CANCELLED',
                actorUserId: params.actorUserId ?? 'SYSTEM',
                actorRole: 'SYSTEM',
                effectiveDate: att.date,
                reason: params.trigger,
                previousValue: {
                  status: att.status,
                  checkIn: att.checkIn,
                  checkOut: att.checkOut,
                  notes: att.notes,
                } as never,
                newValue: {
                  status: AttendanceStatus.CANCELLED,
                  checkIn: null,
                  checkOut: null,
                  notes: cancelledNotes,
                } as never,
              },
            });
          }
        }
      }
    }

    return {
      processedCount: results.filter((r) => r.outcome === 'REPROCESSED').length,
      skippedManualCorrectionCount: results.filter(
        (r) => r.outcome === 'SKIPPED_MANUAL_CORRECTION',
      ).length,
      failedCount: results.filter((r) => r.outcome === 'FAILED').length,
      results,
    };
  }
}
