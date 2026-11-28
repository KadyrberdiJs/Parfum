import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { FulfillmentType } from '../../../../generated/prisma/enums';

function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsEnum(FulfillmentType)
  fulfillmentType?: FulfillmentType;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @IsInt()
  @IsPositive()
  giftPackageId?: number | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  giftRecipient?: string | null;

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  giftMessage?: string | null;
}
