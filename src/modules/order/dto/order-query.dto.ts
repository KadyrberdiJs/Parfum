import { IsEnum, IsOptional } from 'class-validator';
import { OrderStatus } from '../../../../generated/prisma/enums';
import { PaginationDto } from '../../../common/pagination.dto';

// Order list for shop managers: ?status=PENDING shows what still needs a call.
export class OrderQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;
}
