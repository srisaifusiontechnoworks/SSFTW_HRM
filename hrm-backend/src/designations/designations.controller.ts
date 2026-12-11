import {
  Body,
  Controller,
  Delete,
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
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import {
  type CreateDesignationDto,
  DesignationsService,
  type UpdateDesignationDto,
} from './designations.service.js';

@ApiTags('Designations')
@ApiBearerAuth()
@Controller('designations')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DesignationsController {
  constructor(private readonly designationsService: DesignationsService) {}

  @Post()
  @Permissions('designation:manage')
  @ApiOperation({ summary: 'Create a department designation (requires designation:manage)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['departmentId', 'name'],
      properties: {
        departmentId: { type: 'string' },
        name: { type: 'string', example: 'Supervisor' },
        description: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Designation created' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Department not found' })
  @ApiResponse({ status: 409, description: 'Duplicate designation in department' })
  create(@Body() body: CreateDesignationDto) {
    return this.designationsService.create(body);
  }

  @Get()
  @Permissions('designation:read')
  @ApiOperation({ summary: 'List designations, optionally filtered by departmentId' })
  @ApiQuery({ name: 'departmentId', required: false, type: 'string' })
  @ApiResponse({ status: 200, description: 'List of designations' })
  findAll(@Query('departmentId') departmentId?: string) {
    return this.designationsService.findAll(departmentId);
  }

  @Get(':id')
  @Permissions('designation:read')
  @ApiOperation({ summary: 'Get designation by ID (requires designation:read)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Designation found' })
  @ApiResponse({ status: 404, description: 'Designation not found' })
  findOne(@Param('id') id: string) {
    return this.designationsService.findOne(id);
  }

  @Patch(':id')
  @Permissions('designation:manage')
  @ApiOperation({ summary: 'Update designation (requires designation:manage)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        departmentId: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Designation updated' })
  @ApiResponse({ status: 404, description: 'Designation or department not found' })
  @ApiResponse({ status: 409, description: 'Duplicate designation in department' })
  update(@Param('id') id: string, @Body() body: UpdateDesignationDto) {
    return this.designationsService.update(id, body);
  }

  @Delete(':id')
  @Permissions('designation:manage')
  @ApiOperation({ summary: 'Delete designation (requires designation:manage)' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({ status: 200, description: 'Designation deleted' })
  @ApiResponse({ status: 404, description: 'Designation not found' })
  @ApiResponse({ status: 409, description: 'Designation assigned to employees' })
  remove(@Param('id') id: string) {
    return this.designationsService.remove(id);
  }
}
