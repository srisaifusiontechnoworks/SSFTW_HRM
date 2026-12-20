import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, Matches } from 'class-validator';

export class ProbationEligibilityDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsBoolean()
  eligible!: boolean;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'effectiveFrom must be YYYY-MM-DD',
  })
  effectiveFrom!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}
