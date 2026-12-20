import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { AbsenceDecision } from '../../generated/prisma/client.js';

export class RegularizeAbsenceDateDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be YYYY-MM-DD',
  })
  date!: string;

  @IsNumber()
  @IsIn([0.5, 1], { message: 'lopDays per date must be 0.5 or 1' })
  lopDays!: number;
}

export class RegularizeAbsenceDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate must be YYYY-MM-DD',
  })
  startDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate must be YYYY-MM-DD',
  })
  endDate!: string;

  @IsString()
  @IsNotEmpty()
  investigationReason!: string;

  @IsEnum(AbsenceDecision)
  decision!: AbsenceDecision;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional()
  clDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional()
  lopDays?: number;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  remarks?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RegularizeAbsenceDateDto)
  @ApiPropertyOptional()
  selectedDates?: RegularizeAbsenceDateDto[];
}
