import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsNumber, IsString, Max, Min } from 'class-validator';

export class AdjustLeaveBalanceDto {
  @IsString()
  @IsNotEmpty()
  employeeId!: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsNumber()
  quantity!: number;

  @IsString()
  @IsNotEmpty()
  remarks!: string;
}
