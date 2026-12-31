import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import {
  AttendanceReportsService,
  type AttendanceReportQuery,
} from './attendance-reports.service.js';
import { AttendanceRequestService } from './attendance-request.service.js';
import {
  CeoDecisionDto,
  CreateAttendanceRequestDto,
  ListAttendanceRequestsQueryDto,
  ProposeAttendanceCorrectionDto,
} from './dto/attendance-request.dto.js';
import {
  CreateSundayWorkProposalDto,
  ReviewSundayWorkProposalDto,
} from './dto/sunday-work.dto.js';
import {
  AttendanceService,
  type CorrectAttendanceDto,
  type CsvImportDto,
  type ListAttendanceQueryDto,
  type ManualAttendanceDto,
  type PunchDto,
} from './attendance.service.js';
import { AttendanceCalculationService } from './attendance-calculation.service.js';
import { AttendanceLedgerService } from './attendance-ledger.service.js';
import {
  SimulatedBiometricService,
  type SimulatedPunchInput,
} from './simulated-biometric.service.js';
import { SundayWorkService } from './sunday-work.service.js';

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('attendance')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly attendanceRequestService: AttendanceRequestService,
    private readonly attendanceReportsService: AttendanceReportsService,
    private readonly sundayWorkService: SundayWorkService,
    private readonly simulatedBiometricService: SimulatedBiometricService,
    private readonly attendanceCalculationService: AttendanceCalculationService,
    private readonly attendanceLedgerService: AttendanceLedgerService,
  ) {}

  @Get('ledger/daily')
  @Permissions('attendance:read')
  getDailyLedger(
    @Query('date') date?: string,
    @Query('departmentId') departmentId?: string,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: string,
  ) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    return this.attendanceLedgerService.getDailyLedger({
      date: targetDate,
      departmentId,
      employeeId,
      status,
    });
  }

  @Get('ledger/monthly')
  @Permissions('attendance:read')
  getMonthlyLedger(
    @Query('month') month?: string,
    @Query('departmentId') departmentId?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const targetMonth = month || new Date().toISOString().slice(0, 7);
    return this.attendanceLedgerService.getMonthlyLedger({
      month: targetMonth,
      departmentId,
      employeeId,
    });
  }

  @Get('settings/grace-period')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'Get company-wide attendance check-in grace period (minutes)' })
  getCompanyGracePeriod() {
    return this.attendanceCalculationService.getCompanyGracePeriodSetting();
  }

  @Put('settings/grace-period')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Update company-wide attendance check-in grace period (HR only)' })
  updateCompanyGracePeriod(
    @Body() body: { gracePeriodMinutes: number },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceCalculationService.updateCompanyGracePeriod(
      user,
      body?.gracePeriodMinutes,
    );
  }

  @Get('grace-period-config')
  @Permissions('attendance:read')
  getGracePeriodConfig() {
    return this.attendanceCalculationService.getGracePeriodConfig();
  }

  @Post('grace-period-config')
  @Permissions('attendance:read')
  proposeGracePeriodConfig(
    @Body() body: { recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY'; reason: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceCalculationService.proposeGracePeriodConfig(
      user,
      body?.recurrence,
      body?.reason,
    );
  }

  @Patch('grace-period-config/:id/approve')
  @Permissions('attendance:read')
  approveGracePeriodConfig(
    @Param('id') id: string,
    @Body() body: { remarks?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceCalculationService.decideGracePeriodConfig(
      user,
      id,
      'APPROVED',
      body?.remarks,
    );
  }

  @Patch('grace-period-config/:id/reject')
  @Permissions('attendance:read')
  rejectGracePeriodConfig(
    @Param('id') id: string,
    @Body() body: { remarks?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceCalculationService.decideGracePeriodConfig(
      user,
      id,
      'REJECTED',
      body?.remarks,
    );
  }

  @Post('simulated-punches')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'Submit simulated biometric punch (HR only, Step A Shift Resolution)' })
  submitSimulatedPunch(
    @Body() body: SimulatedPunchInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.simulatedBiometricService.submitSimulatedPunch(user, body);
  }

  @Get('simulated-punches')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'List simulated biometric punches (HR only)' })
  listSimulatedPunches(@CurrentUser() user: AuthenticatedUser) {
    return this.simulatedBiometricService.listSimulatedPunches(user);
  }

  @Get('me')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'Get authenticated employee attendance history' })
  @ApiResponse({ status: 200, description: 'Own attendance records' })
  findMyAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAttendanceQueryDto,
  ) {
    return this.attendanceService.findMyAttendance(user.id, query);
  }

  @Get('me/:id')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'Get authenticated employee attendance detail with punches' })
  @ApiResponse({ status: 200, description: 'Own attendance detail' })
  findMyAttendanceById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.attendanceService.findMyAttendanceById(user.id, id);
  }

  @Post('me/check-in')
  @Permissions('self_attendance:punch')
  @ApiOperation({ summary: 'Record personal check-in for authenticated user' })
  @ApiResponse({ status: 201, description: 'Personal check-in recorded' })
  selfCheckIn(@CurrentUser() user: AuthenticatedUser) {
    return this.attendanceService.selfCheckIn(user.id);
  }

  @Post('me/check-out')
  @Permissions('self_attendance:punch')
  @ApiOperation({ summary: 'Record personal check-out for authenticated user' })
  @ApiResponse({ status: 201, description: 'Personal check-out recorded' })
  selfCheckOut(@CurrentUser() user: AuthenticatedUser) {
    return this.attendanceService.selfCheckOut(user.id);
  }

  @Post('sunday-proposals')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'HR proposes a Sunday as an approved working day' })
  proposeSundayWork(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateSundayWorkProposalDto,
  ) {
    return this.sundayWorkService.propose(user, body);
  }

  @Get('sunday-proposals')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'List Sunday working day proposals' })
  listSundayWorkProposals(
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.sundayWorkService.listProposals({
      status,
      from,
      to,
      departmentId,
    });
  }

  @Patch('sunday-proposals/:id/approve')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'CEO approves a Sunday working day proposal' })
  approveSundayWorkProposal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: ReviewSundayWorkProposalDto,
  ) {
    return this.sundayWorkService.reviewProposal(
      user,
      id,
      'APPROVED',
      body?.decisionReason,
    );
  }

  @Patch('sunday-proposals/:id/reject')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'CEO rejects a Sunday working day proposal' })
  rejectSundayWorkProposal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: ReviewSundayWorkProposalDto,
  ) {
    return this.sundayWorkService.reviewProposal(
      user,
      id,
      'REJECTED',
      body?.decisionReason,
    );
  }

  @Get('summary')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'Get daily attendance summary with department counts' })
  @ApiQuery({ name: 'date', required: false, type: 'string', example: '2026-12-12' })
  @ApiResponse({ status: 200, description: 'Daily attendance summary' })
  getDailySummary(
    @Query('date') date: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceService.getDailySummary(date, user);
  }

  @Get('employee/:employeeId')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'Get attendance history for a specific employee' })
  @ApiParam({ name: 'employeeId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Employee attendance history' })
  findByEmployee(
    @Param('employeeId') employeeId: string,
    @Query() query: ListAttendanceQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceService.findByEmployee(employeeId, query, user);
  }

  @Get()
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'List paginated attendance records with filters' })
  @ApiQuery({ name: 'page', required: false, type: 'integer' })
  @ApiQuery({ name: 'limit', required: false, type: 'integer' })
  @ApiQuery({ name: 'date', required: false, type: 'string' })
  @ApiQuery({ name: 'employeeId', required: false, type: 'string' })
  @ApiQuery({ name: 'departmentId', required: false, type: 'string' })
  @ApiQuery({ name: 'status', required: false, enum: ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE', 'CANCELLED'] })
  @ApiResponse({ status: 200, description: 'Paginated attendance records' })
  findAll(
    @Query() query: ListAttendanceQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceService.findAll(query, user);
  }

  @Post('requests/me')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'Submit an attendance regularization request for self' })
  createMyRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAttendanceRequestDto,
  ) {
    return this.attendanceRequestService.createMyRequest(user, dto);
  }

  @Get('requests/me')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'List own attendance regularization requests' })
  findMyRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.attendanceRequestService.findMyRequests(user);
  }

  @Get('requests')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'List organization-wide attendance regularization requests (HR/CEO)' })
  findAllRequests(
    @Query() query: ListAttendanceRequestsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceRequestService.findAllRequests(user, query);
  }

  @Get('requests/:id')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'Get attendance regularization request details' })
  findRequestById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceRequestService.findRequestById(user, id);
  }

  @Patch('requests/:id/propose')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'HR proposes corrected attendance values for a pending request' })
  proposeCorrection(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ProposeAttendanceCorrectionDto,
  ) {
    return this.attendanceRequestService.proposeCorrection(user, id, dto);
  }

  @Post('requests/:id/approve')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'CEO approves HR-proposed attendance correction' })
  approveRequest(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CeoDecisionDto,
  ) {
    return this.attendanceRequestService.approveRequest(user, id, dto);
  }

  @Post('requests/:id/reject')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'CEO rejects HR-proposed attendance correction' })
  rejectRequest(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CeoDecisionDto,
  ) {
    return this.attendanceRequestService.rejectRequest(user, id, dto);
  }

  @Get('reports')
  @Permissions('self_attendance:read')
  @ApiOperation({ summary: 'Generate attendance reports (Daily, Monthly, Muster Roll, Working Hours, Missing Punch, Discrepancy)' })
  getReport(
    @Query() query: AttendanceReportQuery,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceReportsService.generateReport(query, user);
  }

  @Get(':id')
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'Get attendance details including punches' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Attendance details' })
  @ApiResponse({ status: 404, description: 'Attendance record not found' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.attendanceService.findOne(id, user);
  }

  @Post('check-in')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Record an employee check-in punch' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['employeeId'],
      properties: {
        employeeId: { type: 'string' },
        punchTime: { type: 'string', format: 'date-time' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Check-in recorded' })
  checkIn(@Body() body: PunchDto, @CurrentUser() user: AuthenticatedUser) {
    return this.attendanceService.checkIn(body, user);
  }

  @Post('check-out')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Record an employee check-out punch' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['employeeId'],
      properties: {
        employeeId: { type: 'string' },
        punchTime: { type: 'string', format: 'date-time' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Check-out recorded' })
  checkOut(@Body() body: PunchDto, @CurrentUser() user: AuthenticatedUser) {
    return this.attendanceService.checkOut(body, user);
  }

  @Post('manual')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Create manual daily attendance entry' })
  @ApiResponse({ status: 201, description: 'Manual attendance created' })
  createManual(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ManualAttendanceDto,
  ) {
    return this.attendanceService.createManual(body, user.id, user);
  }

  @Patch(':id')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Correct attendance record with audit log' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Attendance corrected' })
  correctAttendance(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CorrectAttendanceDto,
  ) {
    return this.attendanceService.correctAttendance(id, body, user.id, user);
  }

  @Post('import/csv')
  @Permissions('attendance:manage')
  @ApiOperation({ summary: 'Import attendance punches from CSV' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['csv'],
      properties: {
        csv: {
          type: 'string',
          example: 'employeeCode,punchTime,punchType\nDEV001,2026-12-12T09:00:00Z,CHECK_IN',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'CSV import summary' })
  importCsv(
    @Body() body: CsvImportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.attendanceService.importCsv(body?.csv, user?.id);
  }
}
