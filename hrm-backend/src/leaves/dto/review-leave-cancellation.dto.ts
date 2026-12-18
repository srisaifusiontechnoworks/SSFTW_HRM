import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString } from 'class-validator';
import { CancellationRestorationDecision } from '../../generated/prisma/client.js';

export class ReviewLeaveCancellationDto {
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsEnum(CancellationRestorationDecision)
  @ApiPropertyOptional()
  restorationDecision?: CancellationRestorationDecision;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  remarks?: string;
}
