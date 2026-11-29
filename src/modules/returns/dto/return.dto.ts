import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ReturnKind,
  ReturnReason,
  ReturnStatus,
} from '../../../../generated/prisma/enums';
import { PaginationDto } from '../../../common/pagination.dto';

export class ReturnLineDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  orderItemId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  invoiceItemId?: number;

  // Bottles for an order line, millilitres for an invoice line.
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity: number;

  // Customer returns only: false keeps damaged goods off the shelf.
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}

export class RefundDto {
  @IsInt()
  @Min(1)
  cashRegisterId: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount: number;
}

export class CreateReturnDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  orderId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  invoiceId?: number;

  @IsEnum(ReturnReason)
  reason: ReturnReason;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineDto)
  lines: ReturnLineDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => RefundDto)
  refund?: RefundDto;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ReturnQueryDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  invoiceId?: number;

  @IsOptional()
  @IsEnum(ReturnKind)
  kind?: ReturnKind;

  @IsOptional()
  @IsEnum(ReturnStatus)
  status?: ReturnStatus;
}
