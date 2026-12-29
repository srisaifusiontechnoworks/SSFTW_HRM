import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ShiftType, SundayWorkScope } from '../../generated/prisma/client.js';

export class CreateShiftDto {
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsEnum(ShiftType)
  shiftType?: ShiftType;

  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: 'startTime must be HH:mm' })
  startTime!: string;

  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: 'endTime must be HH:mm' })
  endTime!: string;

  @IsOptional()
  @IsBoolean()
  isOvernight?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  paidBreakMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateShiftDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  endTime?: string;

  @IsOptional()
  @IsBoolean()
  isOvernight?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  paidBreakMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  confirmDeactivation?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AssignShiftDto {
  @IsString()
  employeeId!: string;

  @IsString()
  shiftId!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class BulkAssignShiftDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  employeeIds!: string[];

  @IsString()
  shiftId!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateShiftChangeRequestDto {
  @IsString()
  employeeId!: string;

  @IsString()
  requestedShiftId!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class BulkCreateShiftChangeRequestDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  employeeIds!: string[];

  @IsString()
  requestedShiftId!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ReviewShiftChangeRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class RotationStepDto {
  @IsInt()
  @Min(1)
  stepOrder!: number;

  @IsString()
  shiftId!: string;

  @IsInt()
  @Min(1)
  @Max(365)
  durationDays!: number;
}

export class CreateShiftRotationPatternDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => RotationStepDto)
  steps!: RotationStepDto[];
}

export class AssignEmployeeRotationDto {
  @IsString()
  employeeId!: string;

  @IsString()
  patternId!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}

export class UpdateWeeklyScheduleDto {
  @IsBoolean()
  monday!: boolean;

  @IsBoolean()
  tuesday!: boolean;

  @IsBoolean()
  wednesday!: boolean;

  @IsBoolean()
  thursday!: boolean;

  @IsBoolean()
  friday!: boolean;

  @IsBoolean()
  saturday!: boolean;

  @IsBoolean()
  sunday!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateShiftSundayDeclarationDto {
  @IsDateString()
  date!: string;

  @IsEnum(SundayWorkScope)
  scope!: SundayWorkScope;

  @ValidateIf((o) => o.scope === SundayWorkScope.SELECTED_DEPARTMENTS)
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  departmentIds?: string[];

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ReviewShiftSundayDeclarationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  decisionReason?: string;
}
