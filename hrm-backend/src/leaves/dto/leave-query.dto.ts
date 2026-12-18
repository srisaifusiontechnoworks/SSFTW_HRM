import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { LeaveStatus } from '../../generated/prisma/client.js';

export class LeaveQueryDto {
  @IsOptional()
  @IsEnum(LeaveStatus)
  @ApiPropertyOptional()
  status?: LeaveStatus;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  employeeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  @ApiPropertyOptional()
  year?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  @ApiPropertyOptional()
  month?: number;
}
