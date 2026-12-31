import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { HalfDaySession } from '../../generated/prisma/client.js';

export class ApplyLeaveDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate must be YYYY-MM-DD',
  })
  startDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate must be YYYY-MM-DD',
  })
  endDate!: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional()
  isHalfDay?: boolean;

  @IsOptional()
  @IsEnum(HalfDaySession)
  @ApiPropertyOptional()
  halfDaySession?: HalfDaySession;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  reason?: string;
}
