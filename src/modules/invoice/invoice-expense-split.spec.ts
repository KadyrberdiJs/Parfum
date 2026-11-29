import { Prisma } from '../../../generated/prisma/client';
import { splitExpenses } from './invoice-expense-split';

const money = (value: string) => new Prisma.Decimal(value);
const asText = (values: Prisma.Decimal[]) =>
  values.map((value) => value.toFixed(2));

describe('splitExpenses', () => {
  it('splits by line value', () => {
    expect(
      asText(splitExpenses(money('50'), [money('300'), money('700')])),
    ).toEqual(['15.00', '35.00']);
  });

  it('gives the rounding remainder to the largest share', () => {
    const shares = splitExpenses(money('10'), [
      money('1'),
      money('1'),
      money('1'),
    ]);
    expect(asText(shares)).toEqual(['3.34', '3.33', '3.33']);
  });

  it('splits equally when every line is free', () => {
    expect(asText(splitExpenses(money('9'), [money('0'), money('0')]))).toEqual(
      ['4.50', '4.50'],
    );
  });

  it('returns zero shares when there are no expenses', () => {
    expect(asText(splitExpenses(money('0'), [money('5')]))).toEqual(['0.00']);
  });
});
