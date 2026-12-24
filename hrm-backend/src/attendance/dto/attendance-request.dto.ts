import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  AttendanceRequestStatus,
  AttendanceRequestType,
  AttendanceStatus,
} from '../../generated/prisma/enums.js';

export class CreateAttendanceRequestDto {
  @IsString()
  @IsNotEmpty()
  date!: string;

  @IsEnum(AttendanceRequestType)
  requestType!: AttendanceRequestType;

  @IsOptional()
  @IsString()
  punchId?: string;

  @IsOptional()
  @IsString()
  requestedCheckIn?: string;

  @IsOptional()
  @IsString()
  requestedCheckOut?: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ListAttendanceRequestsQueryDto {
  @IsOptional()
  @IsEnum(AttendanceRequestStatus)
  status?: AttendanceRequestStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  page?: number;

  @IsOptional()
  limit?: number;
}

export class ProposeAttendanceCorrectionDto {
  @IsOptional()
  @IsString()
  proposedCheckIn?: string | null;

  @IsOptional()
  @IsString()
  proposedCheckOut?: string | null;

  @IsOptional()
  @IsEnum(AttendanceStatus)
  proposedStatus?: AttendanceStatus;

  @IsString()
  @IsNotEmpty()
  hrReason!: string;
}

export class CeoDecisionDto {
  @IsOptional()
  @IsString()
  decisionReason?: string;
}
