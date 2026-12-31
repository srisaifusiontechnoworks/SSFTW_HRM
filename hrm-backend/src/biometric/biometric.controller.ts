import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { BiometricService } from './biometric.service.js';

@Controller('iclock')
export class BiometricController {
  constructor(private readonly biometricService: BiometricService) {}

  @Get(['cdata', 'cdata.aspx'])
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async handshake(
    @Query('SN') sn: string | undefined,
    @Query() query: Record<string, string | undefined>,
    @Req() req: Request,
  ): Promise<string> {
    return this.biometricService.handleHandshake(sn, query, req.ip);
  }

  @Post(['cdata', 'cdata.aspx'])
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async receiveCdata(
    @Query('SN') sn: string | undefined,
    @Query('table') table: string | undefined,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<string> {
    const rawBody = typeof body === 'string' ? body : '';
    return this.biometricService.handleCdataUpload(sn, table, rawBody, req.ip);
  }

  @Get(['getrequest', 'getrequest.aspx'])
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async getRequest(
    @Query('SN') sn: string | undefined,
    @Req() req: Request,
  ): Promise<string> {
    return this.biometricService.handleGetRequest(sn, req.ip);
  }

  @Post(['devicecmd', 'devicecmd.aspx'])
  @HttpCode(HttpStatus.OK)
  @Header('Content-Type', 'text/plain; charset=utf-8')
  async deviceCmd(@Query('SN') sn: string | undefined): Promise<string> {
    return this.biometricService.handleDeviceCmd(sn);
  }

  @Get(['ping', 'ping.aspx'])
  @Header('Content-Type', 'text/plain; charset=utf-8')
  ping(): string {
    return this.biometricService.handlePing();
  }
}

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('biometric')
export class BiometricAdminController {
  constructor(private readonly biometricService: BiometricService) {}

  @Get('employees/:employeeId/mappings')
  @Permissions('employee:read')
  listEmployeeMappings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
  ) {
    return this.biometricService.listEmployeeMappings(user, employeeId);
  }

  @Post('employees/:employeeId/mappings')
  @Permissions('employee:manage')
  upsertEmployeeMapping(
    @CurrentUser() user: AuthenticatedUser,
    @Param('employeeId') employeeId: string,
    @Body() body: { serialNumber?: string; deviceUserPin: string },
  ) {
    return this.biometricService.upsertEmployeeMapping(user, employeeId, body);
  }

  @Get('input-logs')
  @Permissions('employee:read')
  listInputLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('date') date?: string,
    @Query('deviceUserPin') deviceUserPin?: string,
    @Query('mappingStatus') mappingStatus?: string,
  ) {
    return this.biometricService.listInputLogs(user, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      date,
      deviceUserPin,
      mappingStatus,
    });
  }
}
