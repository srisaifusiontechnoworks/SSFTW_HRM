import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import {
  type CreateMachineDto,
  type CreateOperationalIssueDto,
  type CreateProductionTaskDto,
  type CreateWorkCentreDto,
  ProductionService,
  type UpdateMachineStatusDto,
  type UpdateOperationalIssueDto,
  type UpdateProductionTaskDto,
} from './production.service.js';

@ApiTags('Production')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('production')
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Get('work-centres')
  @Permissions('production:read')
  listWorkCentres(@CurrentUser() user: AuthenticatedUser) {
    return this.productionService.listWorkCentres(user);
  }

  @Post('work-centres')
  @Permissions('production:manage')
  createWorkCentre(
    @Body() body: CreateWorkCentreDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.createWorkCentre(body, user);
  }

  @Get('machines')
  @Permissions('production:read')
  listMachines(@CurrentUser() user: AuthenticatedUser) {
    return this.productionService.listMachines(user);
  }

  @Post('machines')
  @Permissions('production:manage')
  createMachine(
    @Body() body: CreateMachineDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.createMachine(body, user);
  }

  @Patch('machines/:id/status')
  @Permissions('production:manage')
  updateMachineStatus(
    @Param('id') id: string,
    @Body() body: UpdateMachineStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.updateMachineStatus(id, body, user);
  }

  @Get('tasks')
  @Permissions('production:read')
  listTasks(@CurrentUser() user: AuthenticatedUser) {
    return this.productionService.listTasks(user);
  }

  @Post('tasks')
  @Permissions('production:manage')
  createTask(
    @Body() body: CreateProductionTaskDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.createTask(body, user);
  }

  @Patch('tasks/:id')
  @Permissions('production:manage')
  updateTask(
    @Param('id') id: string,
    @Body() body: UpdateProductionTaskDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.updateTask(id, body, user);
  }

  @Get('issues')
  @Permissions('production:read')
  listIssues(@CurrentUser() user: AuthenticatedUser) {
    return this.productionService.listIssues(user);
  }

  @Post('issues')
  @Permissions('production:manage')
  createIssue(
    @Body() body: CreateOperationalIssueDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.createIssue(body, user);
  }

  @Patch('issues/:id')
  @Permissions('production:manage')
  updateIssue(
    @Param('id') id: string,
    @Body() body: UpdateOperationalIssueDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.productionService.updateIssue(id, body, user);
  }
}
