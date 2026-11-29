import { Prisma } from '../../../generated/prisma/client';
import { roundMoney } from '../../common/money';

export type ReturnedSoFar = { quantity: number; amount: Prisma.Decimal };

// The return that takes the last pieces gets the exact remainder, so partial returns add up to the line.
export function returnLineAmount(
  lineAmount: Prisma.Decimal,
  lineQuantity: number,
  returnedSoFar: ReturnedSoFar,
  quantity: number,
) {
  if (returnedSoFar.quantity + quantity === lineQuantity) {
    return lineAmount.minus(returnedSoFar.amount);
  }
  return roundMoney(lineAmount.mul(quantity).div(lineQuantity));
}
