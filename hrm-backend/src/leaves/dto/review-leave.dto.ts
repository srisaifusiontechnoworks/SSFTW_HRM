import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

export type ReviewDecision = 'APPROVED' | 'REJECTED';

export class ReviewLeaveDto {
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: ReviewDecision;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  remarks?: string;
}
