import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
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
  EmployeeDocumentsService,
  type UpdateEmployeeDocumentDto,
  type UploadedDocumentFile,
} from './employee-documents.service.js';
import {
  EmployeeIdentityService,
  type UpsertEmployeeIdentityDto,
  type VerifyEmployeeIdentityDto,
} from './employee-identity.service.js';
import {
  type CreateEmployeeDto,
  type CreateGuardianDto,
  EmployeesService,
  type ListEmployeesQueryDto,
  type UpdateEmployeeDto,
  type UpdateEmployeeStatusDto,
  type UpdateGuardianDto,
  type UpdateSelfProfileDto,
} from './employees.service.js';

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EmployeesController {
  constructor(
    private readonly employeesService: EmployeesService,
    private readonly employeeIdentityService: EmployeeIdentityService,
    private readonly employeeDocumentsService: EmployeeDocumentsService,
  ) {}
  @Get()
  @Permissions('employee:read')
  @ApiOperation({ summary: 'List employees with pagination and filters (requires employee:read)' })
  @ApiQuery({ name: 'page', required: false, type: 'integer', example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: 'integer', example: 20 })
  @ApiQuery({ name: 'search', required: false, type: 'string', description: 'Search by employeeCode, firstName, or lastName' })
  @ApiQuery({ name: 'departmentId', required: false, type: 'string' })
  @ApiQuery({ name: 'designationId', required: false, type: 'string' })
  @ApiQuery({ name: 'employmentStatus', required: false, enum: ['ACTIVE', 'PROBATION', 'ON_LEAVE', 'TERMINATED', 'RESIGNED'] })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of employees',
    schema: {
      example: {
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid query parameters' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  findAll(
    @Query() query: ListEmployeesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.findAll(query, user);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get logged-in employee profile' })
  @ApiResponse({ status: 200, description: 'Own employee profile' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Employee profile not found' })
  findMe(@CurrentUser() user: AuthenticatedUser) {
    return this.employeesService.findMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update logged-in employee personal details' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        firstName: { type: 'string' },
        lastName: { type: 'string' },
        phone: { type: 'string', nullable: true },
        email: { type: 'string', nullable: true },
        assignedHrId: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Profile updated' })
  @ApiResponse({ status: 400, description: 'Empty or restricted fields supplied' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Employee profile not found' })
  @ApiResponse({ status: 409, description: 'Duplicate email' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateSelfProfileDto,
  ) {
    return this.employeesService.updateMe(
      user.id,
      body as Record<string, unknown>,
    );
  }

  @Get(':id')
  @Permissions('employee:read')
  @ApiOperation({ summary: 'Get employee details by ID (requires employee:read)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Employee details' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Employee not found' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.employeesService.findOne(id, user);
  }

  @Patch(':id')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Update employee details (requires employee:manage)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        firstName: { type: 'string' },
        lastName: { type: 'string' },
        departmentId: { type: 'string' },
        designationId: { type: 'string' },
        hireDate: { type: 'string', format: 'date' },
        baseSalary: { type: 'number' },
        phone: { type: 'string', nullable: true },
        email: { type: 'string', nullable: true },
        assignedHrId: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Employee updated' })
  @ApiResponse({ status: 400, description: 'Invalid input or designation/department mismatch' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Employee, department, or designation not found' })
  @ApiResponse({ status: 409, description: 'Duplicate email' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.update(id, body, user);
  }

  @Post()
  @Permissions('employee:manage')
  @ApiOperation({
    summary: 'Create employee and provision login account (requires employee:manage)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'employeeCode',
        'firstName',
        'lastName',
        'departmentId',
        'designationId',
        'hireDate',
        'baseSalary',
      ],
      properties: {
        employeeCode: { type: 'string', example: 'EMP001' },
        firstName: { type: 'string', example: 'Arun' },
        lastName: { type: 'string', example: 'Kumar' },
        departmentId: { type: 'string' },
        designationId: { type: 'string' },
        hireDate: { type: 'string', format: 'date', example: '2026-12-11' },
        baseSalary: { type: 'number', example: 35000 },
        phone: { type: 'string', example: '+91-9876543210' },
        email: { type: 'string', example: 'arun@ssftw.local' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Employee and login account created' })
  @ApiResponse({ status: 400, description: 'Invalid input or designation/department mismatch' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Department or designation not found' })
  @ApiResponse({ status: 409, description: 'Duplicate employeeCode or email' })
  create(@Body() body: CreateEmployeeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.employeesService.create(body, user);
  }

  @Patch(':id/status')
  @Permissions('employee:manage')
  @ApiOperation({
    summary: 'Update employee account status (requires employee:manage)',
  })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['status'],
      properties: {
        status: {
          type: 'string',
          enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
          example: 'INACTIVE',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Employee account status updated' })
  @ApiResponse({ status: 400, description: 'Invalid status value' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Employee not found' })
  updateStatus(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.updateStatus(id, body, user);
  }

  @Delete(':id')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Archive (soft-delete) employee (CEO only)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Employee archived' })
  @ApiResponse({ status: 403, description: 'Only CEO can archive employees' })
  @ApiResponse({ status: 404, description: 'Employee not found' })
  archive(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.archive(id, body?.reason ?? '', user);
  }

  @Get('me/guardians')
  @ApiOperation({ summary: 'Get logged-in employee guardians' })
  @ApiResponse({ status: 200, description: 'Guardian list returned' })
  getMyGuardians(@CurrentUser() user: AuthenticatedUser) {
    return this.employeesService.getMyGuardians(user.id);
  }

  @Get(':employeeId/guardians')
  @Permissions('employee:read')
  @ApiOperation({ summary: 'List guardians for an employee' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Guardian list returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Employee not found' })
  getGuardians(
    @Param('employeeId') employeeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.getGuardians(employeeId, user);
  }

  @Post(':employeeId/guardians')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Add a guardian for an employee (max 2)' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 201, description: 'Guardian created' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 409, description: 'Priority conflict or max reached' })
  addGuardian(
    @Param('employeeId') employeeId: string,
    @Body() body: CreateGuardianDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.addGuardian(employeeId, body, user);
  }

  @Patch(':employeeId/guardians/:guardianId')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Update an employee guardian' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiParam({ name: 'guardianId', description: 'Guardian UUID' })
  @ApiResponse({ status: 200, description: 'Guardian updated' })
  @ApiResponse({ status: 404, description: 'Guardian not found' })
  @ApiResponse({ status: 409, description: 'Priority conflict' })
  updateGuardian(
    @Param('employeeId') employeeId: string,
    @Param('guardianId') guardianId: string,
    @Body() body: UpdateGuardianDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.updateGuardian(
      employeeId,
      guardianId,
      body,
      user,
    );
  }

  @Delete(':employeeId/guardians/:guardianId')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Delete an employee guardian' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiParam({ name: 'guardianId', description: 'Guardian UUID' })
  @ApiResponse({ status: 200, description: 'Guardian deleted' })
  @ApiResponse({ status: 404, description: 'Guardian not found' })
  deleteGuardian(
    @Param('employeeId') employeeId: string,
    @Param('guardianId') guardianId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.deleteGuardian(employeeId, guardianId, user);
  }

  @Get('me/identity')
  @ApiOperation({ summary: 'Get logged-in employee masked identity' })
  @ApiResponse({ status: 200, description: 'Masked identity returned' })
  getMyIdentity(@CurrentUser() user: AuthenticatedUser) {
    return this.employeeIdentityService.getMyMaskedIdentity(user.id);
  }

  @Get(':employeeId/identity')
  @Permissions('employee_identity:read')
  @ApiOperation({ summary: 'Get masked identity details for an employee' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Masked identity returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Employee not found' })
  getIdentity(
    @Param('employeeId') employeeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeIdentityService.getMaskedIdentity(employeeId, user);
  }

  @Put(':employeeId/identity')
  @Permissions('employee_identity:manage')
  @ApiOperation({ summary: 'Create or update employee PAN/Aadhaar identity' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Masked identity returned' })
  @ApiResponse({ status: 400, description: 'Invalid format' })
  @ApiResponse({ status: 409, description: 'Duplicate identity' })
  upsertIdentity(
    @Param('employeeId') employeeId: string,
    @Body() body: UpsertEmployeeIdentityDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeIdentityService.upsertIdentity(employeeId, body, user);
  }

  @Get(':employeeId/identity/unmasked')
  @Permissions('employee_identity:read_unmasked')
  @ApiOperation({ summary: 'Get unmasked identity details (audited)' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Unmasked identity returned' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  getUnmaskedIdentity(
    @Param('employeeId') employeeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeIdentityService.getUnmaskedIdentity(employeeId, user);
  }

  @Patch(':employeeId/identity/verification')
  @Permissions('employee_identity:verify')
  @ApiOperation({ summary: 'Verify or reject employee identity' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Verification status updated' })
  @ApiResponse({ status: 400, description: 'Invalid status or missing reason' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  verifyIdentity(
    @Param('employeeId') employeeId: string,
    @Body() body: VerifyEmployeeIdentityDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeIdentityService.verifyIdentity(employeeId, body, user);
  }

  @Get('me/documents')
  @ApiOperation({ summary: 'List logged-in employee documents' })
  @ApiResponse({ status: 200, description: 'Document list returned' })
  listMyDocuments(@CurrentUser() user: AuthenticatedUser) {
    return this.employeeDocumentsService.listMyDocuments(user.id);
  }

  @Get('me/documents/:documentId/download')
  @ApiOperation({ summary: 'Download logged-in employee document' })
  async downloadMyDocument(
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const doc = await this.employeeDocumentsService.getMyDocumentStream(
      user.id,
      documentId,
      'download',
    );
    const safeFilename = `${doc.title.replace(/[^a-zA-Z0-9._-]/g, '_')}${doc.ext}`;
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(doc.stream);
  }

  @Get('me/documents/:documentId/preview')
  @ApiOperation({ summary: 'Preview logged-in employee document inline' })
  async previewMyDocument(
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const doc = await this.employeeDocumentsService.getMyDocumentStream(
      user.id,
      documentId,
      'preview',
    );
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(doc.stream);
  }

  @Get(':employeeId/documents')
  @Permissions('employee_document:read')
  @ApiOperation({ summary: 'List documents for an employee' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Document list returned' })
  listDocuments(
    @Param('employeeId') employeeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeDocumentsService.listDocuments(employeeId, user);
  }

  @Post(':employeeId/documents')
  @Permissions('employee_document:upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload a private employee document' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 201, description: 'Document uploaded' })
  @ApiResponse({ status: 400, description: 'Invalid file or metadata' })
  uploadDocument(
    @Param('employeeId') employeeId: string,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body('category') category: string | undefined,
    @Body('title') title: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeDocumentsService.uploadDocument(
      employeeId,
      file,
      category,
      title,
      user,
    );
  }

  @Get(':employeeId/documents/:documentId/download')
  @Permissions('employee_document:download')
  @ApiOperation({ summary: 'Download an employee document' })
  async downloadDocument(
    @Param('employeeId') employeeId: string,
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const doc = await this.employeeDocumentsService.getDocumentStream(
      employeeId,
      documentId,
      'download',
      user,
    );
    const safeFilename = `${doc.title.replace(/[^a-zA-Z0-9._-]/g, '_')}${doc.ext}`;
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(doc.stream);
  }

  @Get(':employeeId/documents/:documentId/preview')
  @Permissions('employee_document:download')
  @ApiOperation({ summary: 'Preview an employee document inline' })
  async previewDocument(
    @Param('employeeId') employeeId: string,
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const doc = await this.employeeDocumentsService.getDocumentStream(
      employeeId,
      documentId,
      'preview',
      user,
    );
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(doc.stream);
  }

  @Patch(':employeeId/documents/:documentId')
  @Permissions('employee_document:manage')
  @ApiOperation({ summary: 'Update employee document metadata' })
  updateDocumentMetadata(
    @Param('employeeId') employeeId: string,
    @Param('documentId') documentId: string,
    @Body() body: UpdateEmployeeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeDocumentsService.updateDocumentMetadata(
      employeeId,
      documentId,
      body,
      user,
    );
  }

  @Delete(':employeeId/documents/:documentId')
  @Permissions('employee_document:manage')
  @ApiOperation({ summary: 'Delete an employee document' })
  deleteDocument(
    @Param('employeeId') employeeId: string,
    @Param('documentId') documentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeeDocumentsService.deleteDocument(
      employeeId,
      documentId,
      user,
    );
  }

  @Get(':employeeId/activity')
  @Permissions('employee:read')
  @ApiOperation({ summary: 'Get sanitized audit activity history for an employee' })
  @ApiParam({ name: 'employeeId', description: 'Employee UUID' })
  @ApiResponse({ status: 200, description: 'Activity history returned' })
  getActivityHistory(
    @Param('employeeId') employeeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.employeesService.getActivityHistory(employeeId, user);
  }
}
