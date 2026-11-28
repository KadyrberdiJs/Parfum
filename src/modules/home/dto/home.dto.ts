import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { HomeSectionType } from '../../../../generated/prisma/enums';

// A site path ("/shop?collection=winter") or a full http(s) URL; never "javascript:" or protocol-relative links.
const SAFE_LINK = /^(\/(?!\/)\S*|https?:\/\/\S+)$/;
const LINK_MESSAGE =
  'linkUrl must be a site path starting with "/" or an http(s) URL';

const definedOnly = (_object: unknown, value: unknown) => value !== undefined;

// Shared editable fields. Text fields accept null to clear them.
class HomeContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  eyebrow?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  body?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  linkLabel?: string | null;

  // Turkmen and Russian versions; left empty, the English text above is shown.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  eyebrowTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  eyebrowRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  titleTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  titleRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bodyTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bodyRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  linkLabelTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  linkLabelRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(SAFE_LINK, { message: LINK_MESSAGE })
  linkUrl?: string | null;

  @IsOptional()
  @IsInt()
  @IsPositive()
  categoryId?: number | null;

  @IsOptional()
  @IsInt()
  @IsPositive()
  collectionId?: number | null;

  @ValidateIf(definedOnly)
  @IsInt()
  @Min(0)
  position?: number;

  @ValidateIf(definedOnly)
  @IsBoolean()
  isActive?: boolean;
}

export class CreateHomeSectionDto extends HomeContentDto {
  @IsEnum(HomeSectionType)
  type: HomeSectionType;
}

export class UpdateHomeSectionDto extends HomeContentDto {}

export class CreateHomeItemDto extends HomeContentDto {}

export class UpdateHomeItemDto extends HomeContentDto {}

export class ReorderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @IsPositive({ each: true })
  ids: number[];
}

export class CreateAnnouncementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  text: string;

  // Turkmen and Russian versions; left empty, the English text above is shown.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  textTk?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  textRu?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(SAFE_LINK, { message: LINK_MESSAGE })
  linkUrl?: string | null;

  @ValidateIf(definedOnly)
  @IsInt()
  @Min(0)
  position?: number;

  @ValidateIf(definedOnly)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAnnouncementDto extends PartialType(CreateAnnouncementDto, {
  skipNullProperties: false,
}) {}

export const IMAGE_SLOTS = {
  primary: 'primary',
  secondary: 'secondary',
} as const;
export type ImageSlot = keyof typeof IMAGE_SLOTS;
export const SLOT_POSITION: Record<ImageSlot, number> = {
  primary: 0,
  secondary: 1,
};
