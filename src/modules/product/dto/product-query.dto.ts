import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../../common/pagination.dto';

export const PRODUCT_SORTS = [
  'newest',
  'price_asc',
  'price_desc',
  'name',
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function trimmed({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

// ?ids=3,7,12 (or repeated ?ids=) — used for a customer's saved fragrances.
function idList({ value }: { value: unknown }) {
  const raw = Array.isArray(value) ? value.join(',') : value;
  if (typeof raw !== 'string') return raw;
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(Number);
}

function optionalBoolean({ value }: { value: unknown }) {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
}

export class ProductQueryDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  // Category slug; includes the category's direct children.
  @IsOptional()
  @IsString()
  @Matches(SLUG)
  @MaxLength(100)
  category?: string;

  // Collection slug, e.g. "perfumes-for-winter".
  @IsOptional()
  @IsString()
  @Matches(SLUG)
  @MaxLength(100)
  collection?: string;

  // Searches the product name and brand.
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sort?: ProductSort;

  @IsOptional()
  @Transform(optionalBoolean)
  @IsBoolean()
  onSale?: boolean;

  @IsOptional()
  @Transform(idList)
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  ids?: number[];
}
