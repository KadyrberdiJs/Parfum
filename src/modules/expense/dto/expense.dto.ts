import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/pagination.dto';

function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateExpenseCategoryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  shopId?: number;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  nameTk?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  nameRu?: string;
}

export class UpdateExpenseCategoryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  nameTk?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  nameRu?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ExpenseCategoryQueryDto {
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

export class CreateExpenseDto {
  @IsInt()
  @Min(1)
  cashRegisterId: number;

  @IsInt()
  @Min(1)
  categoryId: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ExpenseQueryDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cashRegisterId?: number;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeVoided?: boolean;
}
