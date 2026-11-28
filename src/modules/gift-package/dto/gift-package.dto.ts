import { PartialType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateGiftPackageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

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

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  price: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  position?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateGiftPackageDto extends PartialType(CreateGiftPackageDto, {
  skipNullProperties: false,
}) {}
