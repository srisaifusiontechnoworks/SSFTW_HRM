import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RequestLeaveCancellationDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
