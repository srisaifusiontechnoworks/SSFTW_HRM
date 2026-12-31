import { IsNotEmpty, IsOptional, IsString, IsUrl } from 'class-validator';

export class SubscribePushDto {
  @IsUrl({ protocols: ['https', 'http'], require_tld: false })
  endpoint!: string;

  @IsString()
  @IsNotEmpty()
  p256dh!: string;

  @IsString()
  @IsNotEmpty()
  auth!: string;

  @IsOptional()
  @IsString()
  userAgent?: string;
}
