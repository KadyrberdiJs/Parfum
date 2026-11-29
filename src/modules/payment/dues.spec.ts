import { Prisma } from '../../../generated/prisma/client';
import { calculateDues, refundableOnReturn } from './dues';

const money = (value: string) => new Prisma.Decimal(value);

describe('dues', () => {
  it('subtracts returns and payments and adds refunds back', () => {
    const dues = calculateDues(
      money('1000'),
      money('200'),
      money('1000'),
      money('150'),
    );
    expect(dues.owed.toFixed(2)).toBe('-50.00');
  });

  it('refunds nothing while the reduced total is still unpaid', () => {
    expect(
      refundableOnReturn(money('200'), money('0'), money('300')).toFixed(2),
    ).toBe('0.00');
  });

  it('refunds only what was paid beyond the reduced total', () => {
    expect(
      refundableOnReturn(money('200'), money('0'), money('-120')).toFixed(2),
    ).toBe('120.00');
  });

  it('never refunds more than the return is worth', () => {
    expect(
      refundableOnReturn(money('200'), money('50'), money('-500')).toFixed(2),
    ).toBe('150.00');
  });
});
