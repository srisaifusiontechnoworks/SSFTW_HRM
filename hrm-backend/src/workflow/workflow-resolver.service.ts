import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  WorkflowStageType,
  WorkflowStepStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ResolvedWorkflowStep {
  stepOrder: number;
  stageType: WorkflowStageType;
  assignedUserId: string | null;
  assignedRoleCategory: string | null;
  status: WorkflowStepStatus;
  skipReason: string | null;
  snapshot: Record<string, unknown>;
}

export interface ResolvedWorkflowChain {
  requesterUserId: string;
  requesterEmployeeId: string;
  departmentId: string | null;
  departmentName: string | null;
  steps: ResolvedWorkflowStep[];
}

@Injectable()
export class WorkflowResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveChain(requesterUserId: string): Promise<ResolvedWorkflowChain> {
    const requesterEmployee: {
      id: string;
      userId: string;
      departmentId: string | null;
      designation: string;
      department: { id: string; name: string; code: string } | null;
    } | null = await this.prisma.employee.findUnique({
      where: { userId: requesterUserId },
      select: {
        id: true,
        userId: true,
        departmentId: true,
        designation: true,
        department: { select: { id: true, name: true, code: true } },
      },
    });

    if (!requesterEmployee) {
      throw new NotFoundException('Requester employee record not found');
    }

    const isProduction =
      requesterEmployee.department?.name?.toLowerCase() === 'production' ||
      requesterEmployee.department?.code?.toUpperCase() === 'PROD';

    const visitedUserIds = new Set<string>([requesterUserId]);
    const chainUserIds = new Set<string>();
    const steps: ResolvedWorkflowStep[] = [];
    let stepOrder = 1;

    let supervisorUserId: string | null = null;
    let ppcUserId: string | null = null;
    let managerFromChainUserId: string | null = null;

    // Walk active EmployeeSupervisorAssignment upward within requester's department
    let currentEmployeeId: string | null = requesterEmployee.id;
    const visitedEmployeeIds = new Set<string>([requesterEmployee.id]);

    while (currentEmployeeId) {
      const assignment: {
        supervisorUserId: string;
        supervisorUser: {
          id: string;
          status: string;
          category: string;
          employee: {
            id: string;
            departmentId: string | null;
            designation: string;
          } | null;
        };
      } | null = await this.prisma.employeeSupervisorAssignment.findFirst({
        where: { employeeId: currentEmployeeId, isActive: true },
        select: {
          supervisorUserId: true,
          supervisorUser: {
            select: {
              id: true,
              status: true,
              category: true,
              employee: {
                select: {
                  id: true,
                  departmentId: true,
                  designation: true,
                },
              },
            },
          },
        },
      });

      if (!assignment) break;

      const sup: {
        id: string;
        status: string;
        category: string;
        employee: {
          id: string;
          departmentId: string | null;
          designation: string;
        } | null;
      } = assignment.supervisorUser;
      if (sup.status !== 'ACTIVE') {
        throw new BadRequestException(
          'Reporting chain contains an inactive supervisor',
        );
      }
      if (visitedUserIds.has(sup.id)) {
        if (sup.id === requesterUserId) {
          throw new BadRequestException('Self-reporting is not allowed');
        }
        throw new BadRequestException(
          'Circular reporting relationship detected',
        );
      }
      if (
        requesterEmployee.departmentId &&
        sup.employee?.departmentId &&
        sup.employee.departmentId !== requesterEmployee.departmentId
      ) {
        throw new BadRequestException(
          'Cross-department reporting assignment is not allowed',
        );
      }

      visitedUserIds.add(sup.id);
      chainUserIds.add(sup.id);

      const desig = sup.employee?.designation?.trim().toLowerCase() ?? '';
      if (isProduction && desig === 'ppc' && !ppcUserId) {
        ppcUserId = sup.id;
      } else if (!supervisorUserId && !desig.includes('manager')) {
        supervisorUserId = sup.id;
      } else if (!managerFromChainUserId) {
        managerFromChainUserId = sup.id;
      }

      if (!sup.employee?.id) break;
      if (visitedEmployeeIds.has(sup.employee.id)) {
        throw new BadRequestException(
          'Circular reporting relationship detected',
        );
      }
      visitedEmployeeIds.add(sup.employee.id);
      currentEmployeeId = sup.employee.id;
    }

    // Stage 1: SUPERVISOR
    const missingSupervisorException = !supervisorUserId;
    steps.push({
      stepOrder: stepOrder++,
      stageType: 'SUPERVISOR',
      assignedUserId: supervisorUserId,
      assignedRoleCategory: null,
      status: supervisorUserId ? 'PENDING' : 'SKIPPED',
      skipReason: supervisorUserId
        ? null
        : 'No assigned supervisor — routed to HR exception review',
      snapshot: { departmentId: requesterEmployee.departmentId },
    });

    // Stage 2: PPC (Production only)
    if (isProduction) {
      steps.push({
        stepOrder: stepOrder++,
        stageType: 'PPC',
        assignedUserId: ppcUserId,
        assignedRoleCategory: null,
        status: ppcUserId ? 'PENDING' : 'SKIPPED',
        skipReason: ppcUserId ? null : 'No assigned PPC in reporting chain',
        snapshot: { departmentId: requesterEmployee.departmentId },
      });
    }

    // Stage 3: DEPARTMENT_MANAGER (from chain or DepartmentApprovalAuthority, deduplicated)
    let deptManagerUserId: string | null = managerFromChainUserId;
    let deptManagerSkipReason: string | null = null;

    if (!deptManagerUserId && requesterEmployee.departmentId) {
      const authority = await this.prisma.departmentApprovalAuthority.findFirst(
        {
          where: {
            departmentId: requesterEmployee.departmentId,
            isActive: true,
          },
          select: { userId: true },
        },
      );
      if (authority) {
        if (authority.userId === requesterUserId) {
          deptManagerSkipReason = 'Requester cannot self-approve';
        } else if (chainUserIds.has(authority.userId)) {
          deptManagerSkipReason =
            'Department manager already included in reporting chain';
        } else {
          deptManagerUserId = authority.userId;
        }
      } else {
        deptManagerSkipReason = 'No assigned department manager';
      }
    } else if (!deptManagerUserId) {
      deptManagerSkipReason = 'No assigned department manager';
    }

    steps.push({
      stepOrder: stepOrder++,
      stageType: 'DEPARTMENT_MANAGER',
      assignedUserId: deptManagerUserId,
      assignedRoleCategory: null,
      status: deptManagerUserId ? 'PENDING' : 'SKIPPED',
      skipReason: deptManagerUserId ? null : deptManagerSkipReason,
      snapshot: { departmentId: requesterEmployee.departmentId },
    });

    // Stage 4: HR
    const requesterUser = await this.prisma.user.findUnique({
      where: { id: requesterUserId },
      select: { category: true },
    });
    const isRequesterHr = requesterUser?.category === 'HR';
    steps.push({
      stepOrder: stepOrder++,
      stageType: 'HR',
      assignedUserId: null,
      assignedRoleCategory: 'HR',
      status: isRequesterHr ? 'SKIPPED' : 'PENDING',
      skipReason: isRequesterHr ? 'Requester is HR' : null,
      snapshot:
        !isRequesterHr && missingSupervisorException
          ? { isExceptionRoute: true, reason: 'NO_ASSIGNED_SUPERVISOR' }
          : {},
    });

    // Stage 5: EXECUTIVE (CEO or CIO)
    steps.push({
      stepOrder: stepOrder++,
      stageType: 'EXECUTIVE',
      assignedUserId: null,
      assignedRoleCategory: 'CEO_CIO',
      status: 'PENDING',
      skipReason: null,
      snapshot: { pool: ['CEO', 'CIO'] },
    });

    return {
      requesterUserId,
      requesterEmployeeId: requesterEmployee.id,
      departmentId: requesterEmployee.departmentId,
      departmentName: requesterEmployee.department?.name ?? null,
      steps,
    };
  }
}
