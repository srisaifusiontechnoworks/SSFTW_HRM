import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, Matches } from 'class-validator';

export type ShiftCode = 'SHIFT_1' | 'SHIFT_2';

export class AssignShiftDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsIn(['SHIFT_1', 'SHIFT_2'])
  shiftCode!: ShiftCode;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'effectiveFrom must be YYYY-MM-DD',
  })
  effectiveFrom!: string;
}
