import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCategoryDto {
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
  description?: string;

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

  @IsOptional()
  @IsUrl()
  imageUrl?: string;

  @IsOptional()
  @IsInt()
  @IsPositive()
  parentId?: number;
}
