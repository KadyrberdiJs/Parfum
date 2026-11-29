import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { allocateOldestFirst } from './supplier-settlement';

const money = (value: string) => new Prisma.Decimal(value);

describe('allocateOldestFirst', () => {
  const openInvoices = [
    { invoiceId: 1, owed: money('300') },
    { invoiceId: 2, owed: money('500') },
  ];

  it('pays the oldest invoice first and moves on to the next', () => {
    const slices = allocateOldestFirst(money('450'), openInvoices);
    expect(
      slices.map((slice) => [slice.invoiceId, slice.amount.toFixed(2)]),
    ).toEqual([
      [1, '300.00'],
      [2, '150.00'],
    ]);
  });

  it('stops once the money is used up', () => {
    expect(allocateOldestFirst(money('100'), openInvoices)).toHaveLength(1);
  });

  it('refuses to pay more than is owed', () => {
    expect(() => allocateOldestFirst(money('800.01'), openInvoices)).toThrow(
      BadRequestException,
    );
  });
});
