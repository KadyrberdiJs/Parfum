import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentService } from './payment.service';

const owner: AuthUser = { id: 1, username: 'owner', role: 'ADMIN' };
const money = (value: string) => new Prisma.Decimal(value);

describe('PaymentService', () => {
  const db = {
    order: { findFirst: jest.fn() },
    invoice: { findFirst: jest.fn(), findMany: jest.fn() },
    supplier: { findFirst: jest.fn() },
    payment: { findMany: jest.fn(), create: jest.fn() },
    productReturn: { findMany: jest.fn() },
    cashRegister: { findFirst: jest.fn() },
    balance: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    ledgerEntry: { createMany: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: PaymentService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation(
      (operation: (transaction: unknown) => Promise<unknown>) => operation(db),
    );
    db.payment.findMany.mockResolvedValue([]);
    db.productReturn.findMany.mockResolvedValue([]);
    db.cashRegister.findFirst.mockResolvedValue({ id: 4 });
    db.balance.updateMany.mockResolvedValue({ count: 1 });
    db.payment.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 70, ...data }),
    );
    service = new PaymentService(db as unknown as PrismaService);
  });

  it('refuses to take more than the order still owes', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 7,
      shopId: 2,
      status: 'CONFIRMED',
      total: money('240'),
    });
    db.payment.findMany.mockResolvedValue([
      { orderId: 7, invoiceId: null, amount: money('200') },
    ]);

    await expect(
      service.create({ orderId: 7, cashRegisterId: 4, amount: 40.01 }, owner),
    ).rejects.toThrow('Payment is more than what is owed');
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it('refuses a payment on an order that is still pending', async () => {
    db.order.findFirst.mockResolvedValue({
      id: 7,
      shopId: 2,
      status: 'PENDING',
      total: money('240'),
    });
    await expect(
      service.create({ orderId: 7, cashRegisterId: 4, amount: 10 }, owner),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to pay a supplier from a register without enough money', async () => {
    db.invoice.findFirst.mockResolvedValue({
      id: 5,
      shopId: 2,
      supplierId: 3,
      status: 'POSTED',
      total: money('850'),
    });
    db.balance.findUnique.mockResolvedValue({ balance: money('100') });

    await expect(
      service.create({ invoiceId: 5, cashRegisterId: 4, amount: 150 }, owner),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it('moves money out of the register and lowers what we owe the supplier', async () => {
    db.invoice.findFirst.mockResolvedValue({
      id: 5,
      shopId: 2,
      supplierId: 3,
      status: 'POSTED',
      total: money('850'),
    });
    db.balance.findUnique.mockResolvedValue({ balance: money('500') });

    const payment = await service.create(
      { invoiceId: 5, cashRegisterId: 4, amount: 150 },
      owner,
    );

    expect(payment).toMatchObject({ direction: 'OUT', amount: '150.00' });
    expect(db.ledgerEntry.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          account: 'REGISTER',
          ownerId: 4,
          amount: money('-150'),
        }),
        expect.objectContaining({
          account: 'SUPPLIER',
          ownerId: 3,
          amount: money('150'),
        }),
      ],
    });
  });

  it('settles a supplier oldest invoice first', async () => {
    db.supplier.findFirst.mockResolvedValue({ id: 3, shopId: 2 });
    db.invoice.findMany.mockResolvedValue([
      { id: 1, total: money('300') },
      { id: 2, total: money('500') },
    ]);
    db.balance.findUnique.mockResolvedValue({ balance: money('1000') });

    const payments = await service.settleSupplier(
      { supplierId: 3, cashRegisterId: 4, amount: 450 },
      owner,
    );

    expect(
      payments.map((payment) => [payment.invoiceId, payment.amount]),
    ).toEqual([
      [1, '300.00'],
      [2, '150.00'],
    ]);
  });
});
