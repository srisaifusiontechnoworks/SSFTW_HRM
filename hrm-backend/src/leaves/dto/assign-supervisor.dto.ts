import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AssignSupervisorDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsString()
  @IsNotEmpty()
  supervisorUserId!: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional()
  reason?: string;
}
