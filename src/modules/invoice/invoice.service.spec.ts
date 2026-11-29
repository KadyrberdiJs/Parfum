import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { InvoiceService } from './invoice.service';

const owner: AuthUser = { id: 1, username: 'owner', role: 'ADMIN' };
const money = (value: string) => new Prisma.Decimal(value);

function makeInvoice(status: 'DRAFT' | 'POSTED') {
  return {
    id: 5,
    shopId: 2,
    supplierId: 3,
    code: 'INV0005',
    status,
    goodsTotal: money('800'),
    expensesTotal: money('50'),
    total: money('850'),
    note: null,
    createdById: 1,
    postedAt: null,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    supplier: { id: 3, name: 'Aroma Trade' },
    items: [
      {
        id: 9,
        invoiceId: 5,
        productId: 100,
        quantityMl: 1000,
        pricePerMl: money('0.8'),
        amount: money('800'),
        expenseShare: money('50'),
        landedPricePerMl: money('0.85'),
        product: { id: 100, name: 'Oud Wood', brand: null },
      },
    ],
    expenses: [{ id: 1, invoiceId: 5, name: 'Delivery', amount: money('50') }],
  };
}

describe('InvoiceService posting and cancelling', () => {
  const db = {
    invoice: { findFirst: jest.fn(), update: jest.fn() },
    product: { updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    stockMovement: { create: jest.fn() },
    stockCost: { findMany: jest.fn(), upsert: jest.fn() },
    stockCostMove: {
      createMany: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    ledgerEntry: { createMany: jest.fn() },
    balance: { updateMany: jest.fn(), create: jest.fn() },
    payment: { count: jest.fn() },
    productReturn: { count: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: InvoiceService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation(
      (operation: (transaction: unknown) => Promise<unknown>) => operation(db),
    );
    db.product.updateMany.mockResolvedValue({ count: 1 });
    db.product.findUniqueOrThrow.mockResolvedValue({ stockMl: 1000 });
    db.stockCost.findMany.mockResolvedValue([]);
    db.balance.updateMany.mockResolvedValue({ count: 0 });
    db.invoice.update.mockImplementation(
      ({ data }: { data: { status: 'POSTED' | 'CANCELLED' } }) =>
        Promise.resolve({ ...makeInvoice('POSTED'), status: data.status }),
    );
    service = new InvoiceService(db as unknown as PrismaService);
  });

  it('puts the millilitres on the shelf at landed cost and records the debt to the supplier', async () => {
    db.invoice.findFirst.mockResolvedValue(makeInvoice('DRAFT'));

    const posted = await service.post(5, owner);

    expect(posted.status).toBe('POSTED');
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 100, stockMl: { lte: 2147483647 - 1000 } },
      data: { stockMl: { increment: 1000 } },
    });
    expect(db.stockCostMove.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          productId: 100,
          source: 'INVOICE',
          sourceItemId: 9,
          quantityMl: 1000,
          value: money('850'),
        }),
      ],
    });
    expect(db.balance.create).toHaveBeenCalledWith({
      data: { account: 'SUPPLIER', ownerId: 3, balance: money('-850') },
    });
  });

  it('refuses to post an invoice twice', async () => {
    db.invoice.findFirst.mockResolvedValue(makeInvoice('POSTED'));
    await expect(service.post(5, owner)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(db.product.updateMany).not.toHaveBeenCalled();
  });

  it('refuses to cancel while payments are live', async () => {
    db.invoice.findFirst.mockResolvedValue(makeInvoice('POSTED'));
    db.payment.count.mockResolvedValue(1);

    await expect(service.cancel(5, owner)).rejects.toThrow(
      'Void the payments of this invoice first',
    );
    expect(db.product.updateMany).not.toHaveBeenCalled();
  });
});
