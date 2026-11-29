import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CashRegisterType } from '../../../../generated/prisma/enums';
import { PaginationDto } from '../../../common/pagination.dto';

function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateCashRegisterDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  shopId?: number;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name: string;

  @IsEnum(CashRegisterType)
  type: CashRegisterType;

  // Money already in the drawer or on the card account when the register is set up.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999999.99)
  openingBalance?: number;
}

export class UpdateCashRegisterDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CashRegisterQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  shopId?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class JournalQueryDto extends PaginationDto {
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
