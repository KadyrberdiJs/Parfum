import { Prisma } from '../../../generated/prisma/client';
import { returnLineAmount } from './return-pricing';

const money = (value: string) => new Prisma.Decimal(value);
const nothingReturned = { quantity: 0, amount: money('0') };

describe('returnLineAmount', () => {
  it('prices a partial return in proportion to the line', () => {
    expect(
      returnLineAmount(money('100'), 3, nothingReturned, 1).toFixed(2),
    ).toBe('33.33');
  });

  it('gives the last pieces the exact remainder', () => {
    const first = returnLineAmount(money('100'), 3, nothingReturned, 1);
    const second = returnLineAmount(
      money('100'),
      3,
      { quantity: 1, amount: first },
      1,
    );
    const last = returnLineAmount(
      money('100'),
      3,
      { quantity: 2, amount: first.plus(second) },
      1,
    );
    expect(last.toFixed(2)).toBe('33.34');
    expect(first.plus(second).plus(last).toFixed(2)).toBe('100.00');
  });

  it('returns the whole line amount when everything comes back at once', () => {
    expect(
      returnLineAmount(money('59.90'), 2, nothingReturned, 2).toFixed(2),
    ).toBe('59.90');
  });
});
