import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { SundayWorkScope } from '../../generated/prisma/client.js';

export class CreateSundayWorkProposalDto {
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

export class ReviewSundayWorkProposalDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  decisionReason?: string;
}
