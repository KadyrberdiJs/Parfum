import { Prisma } from '../../generated/prisma/client';

export type MoneyInput = Prisma.Decimal | number | string;

export function toDecimal(value: MoneyInput) {
  return new Prisma.Decimal(value);
}

export function roundMoney(value: MoneyInput) {
  return toDecimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function roundUnitPrice(value: MoneyInput) {
  return toDecimal(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

export function toMoneyString(value: MoneyInput) {
  return toDecimal(value).toFixed(2);
}

export function sumMoney(values: MoneyInput[]) {
  return values.reduce<Prisma.Decimal>(
    (total, value) => total.plus(value),
    new Prisma.Decimal(0),
  );
}

export function minMoney(first: Prisma.Decimal, second: Prisma.Decimal) {
  return first.lessThan(second) ? first : second;
}

export function maxMoney(first: Prisma.Decimal, second: Prisma.Decimal) {
  return first.greaterThan(second) ? first : second;
}
