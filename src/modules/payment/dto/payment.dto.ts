import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../../common/pagination.dto';

export type PaymentTargetDto = {
  orderId?: number;
  invoiceId?: number;
  returnId?: number;
};

export class CreatePaymentDto {
  // Exactly one of orderId, invoiceId or returnId says what the money is for.
  @IsOptional()
  @IsInt()
  @Min(1)
  orderId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  invoiceId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  returnId?: number;

  @IsInt()
  @Min(1)
  cashRegisterId: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class SettleSupplierDto {
  @IsInt()
  @Min(1)
  supplierId: number;

  @IsInt()
  @Min(1)
  cashRegisterId: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999.99)
  amount: number;

  // Limits the payment to these invoices; otherwise every open invoice is paid, oldest first.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  invoiceIds?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class PaymentQueryDto extends PaginationDto {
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  returnId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cashRegisterId?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeVoided?: boolean;
}

export class DuesQueryDto {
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  returnId?: number;
}
