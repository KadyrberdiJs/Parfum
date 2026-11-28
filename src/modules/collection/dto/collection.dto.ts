import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateCollectionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must contain only lowercase letters, numbers and hyphens',
  })
  @MaxLength(100)
  slug: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  // Turkmen and Russian versions; left empty, the English text above is shown.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nameTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  nameRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descriptionTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descriptionRu?: string | null;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCollectionDto extends PartialType(CreateCollectionDto, {
  skipNullProperties: false,
}) {}

// Replaces the collection's products; their order here is the order shown on the site.
export class SetCollectionProductsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @IsPositive({ each: true })
  productIds: number[];
}
