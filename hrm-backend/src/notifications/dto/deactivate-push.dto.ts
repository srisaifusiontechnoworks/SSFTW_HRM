import { IsNotEmpty, IsString } from 'class-validator';

export class DeactivatePushDto {
  @IsString()
  @IsNotEmpty()
  endpoint!: string;
}
