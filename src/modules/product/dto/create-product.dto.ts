import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  ValidateIf,
  Max,
  ArrayMaxSize,
} from 'class-validator';

export class CreateProductVariantDto {
  @IsInt()
  @IsPositive()
  @Max(2147483647)
  ml: number;

  @Max(99999999.99)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  price: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sku?: string;
}

export class CreateProductDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  stockMl?: number;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  // Left out, the slug is generated from the name.
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must contain only lowercase letters, numbers and hyphens',
  })
  @MaxLength(100)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  discountPercent?: number | null;

  @IsOptional()
  @IsDateString()
  discountStartsAt?: string | null;

  @IsOptional()
  @IsDateString()
  discountEndsAt?: string | null;

  @IsInt()
  @IsPositive()
  categoryId: number;

  @IsInt()
  @IsPositive()
  shopId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateProductVariantDto)
  variants: CreateProductVariantDto[];
}
