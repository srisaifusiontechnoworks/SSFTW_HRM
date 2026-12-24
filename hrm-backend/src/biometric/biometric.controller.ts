import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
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
