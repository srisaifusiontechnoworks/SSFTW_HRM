import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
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
  type CreateEmployeeDto,
  EmployeesService,
  type ListEmployeesQueryDto,
  type UpdateEmployeeDto,
  type UpdateEmployeeStatusDto,
  type UpdateSelfProfileDto,
} from './employees.service.js';

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}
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
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Employee updated' })
  @ApiResponse({ status: 400, description: 'Invalid input or designation/department mismatch' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Insufficient permissions' })
  @ApiResponse({ status: 404, description: 'Employee, department, or designation not found' })
  @ApiResponse({ status: 409, description: 'Duplicate email' })
  update(@Param('id') id: string, @Body() body: UpdateEmployeeDto) {
    return this.employeesService.update(id, body);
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
  create(@Body() body: CreateEmployeeDto) {
    return this.employeesService.create(body);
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
  ) {
    return this.employeesService.updateStatus(id, body);
  }
}
