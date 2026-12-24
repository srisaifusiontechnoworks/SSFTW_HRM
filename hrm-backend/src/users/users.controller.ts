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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import type { UserStatus } from '../generated/prisma/client.js';
import { type ListUsersQueryDto, UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('users:manage')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List users with pagination and filters' })
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user details, roles, and effective permissions' })
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate, deactivate, or suspend a user account' })
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: UserStatus },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usersService.updateStatus(id, body?.status, actor.id);
  }

  @Post(':id/roles')
  @ApiOperation({ summary: 'Assign a role to a user' })
  assignRole(
    @Param('id') id: string,
    @Body() body: { roleId?: string; roleCode?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usersService.assignRole(id, body ?? {}, actor);
  }

  @Patch(':id/role')
  @Permissions('employee:manage')
  @ApiOperation({ summary: 'Change a user system role (and optional designation) with audit history' })
  changeRole(
    @Param('id') id: string,
    @Body()
    body: {
      roleId?: string;
      roleCode?: string;
      designationId?: string;
      reason?: string;
    },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usersService.changeUserRole(id, body ?? {}, actor);
  }

  @Delete(':id/roles/:roleId')
  @ApiOperation({ summary: 'Remove a role from a user' })
  removeRole(@Param('id') id: string, @Param('roleId') roleId: string) {
    return this.usersService.removeRole(id, roleId);
  }

  @Get(':id/department-scopes')
  @ApiOperation({ summary: 'List department scopes assigned to a user' })
  getDepartmentScopes(@Param('id') id: string) {
    return this.usersService.getDepartmentScopes(id);
  }

  @Post(':id/department-scopes')
  @ApiOperation({ summary: 'Assign a department scope to a user' })
  assignDepartmentScope(
    @Param('id') id: string,
    @Body() body: { departmentId: string },
  ) {
    return this.usersService.assignDepartmentScope(id, body?.departmentId);
  }

  @Delete(':id/department-scopes/:departmentId')
  @ApiOperation({ summary: 'Remove a department scope from a user' })
  removeDepartmentScope(
    @Param('id') id: string,
    @Param('departmentId') departmentId: string,
  ) {
    return this.usersService.removeDepartmentScope(id, departmentId);
  }
}
