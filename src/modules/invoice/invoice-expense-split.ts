import { Prisma } from '../../../generated/prisma/client';
import { roundMoney, sumMoney } from '../../common/money';

function indexOfLargest(values: Prisma.Decimal[]) {
  let largest = 0;
  values.forEach((value, index) => {
    if (value.greaterThan(values[largest])) largest = index;
  });
  return largest;
}

function proportionalShares(total: Prisma.Decimal, weights: Prisma.Decimal[]) {
  const weightSum = sumMoney(weights);
  if (weightSum.isZero()) {
    return weights.map(() => total.div(weights.length));
  }
  return weights.map((weight) => total.mul(weight).div(weightSum));
}

// Rounds every share to cents and gives the leftover cent(s) to the largest share,
// so the shares always add up to the expense total exactly.
export function splitExpenses(
  totalExpenses: Prisma.Decimal,
  lineValues: Prisma.Decimal[],
) {
  if (lineValues.length === 0) return [];
  const shares = proportionalShares(totalExpenses, lineValues).map((share) =>
    roundMoney(share),
  );
  const remainder = totalExpenses.minus(sumMoney(shares));
  const largest = indexOfLargest(shares);
  shares[largest] = shares[largest].plus(remainder);
  return shares;
}
