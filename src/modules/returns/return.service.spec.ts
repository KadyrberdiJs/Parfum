import { Prisma } from '../../../generated/prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { ReturnService } from './return.service';

const owner: AuthUser = { id: 1, username: 'owner', role: 'ADMIN' };
const money = (value: string) => new Prisma.Decimal(value);

function makeOrder(status: string) {
  return {
    id: 7,
    shopId: 2,
    status,
    total: money('240'),
    items: [
      {
        id: 11,
        productId: 100,
        productName: 'Oud Wood',
        quantity: 2,
        ml: 10,
        lineTotal: money('240'),
      },
    ],
  };
}

describe('ReturnService checks', () => {
  const db = {
    order: { findFirst: jest.fn() },
    productReturnItem: { findMany: jest.fn() },
    productReturn: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: ReturnService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation(
      (operation: (transaction: unknown) => Promise<unknown>) => operation(db),
    );
    db.productReturnItem.findMany.mockResolvedValue([]);
    service = new ReturnService(db as unknown as PrismaService);
  });

  it('only takes returns on completed orders', async () => {
    db.order.findFirst.mockResolvedValue(makeOrder('CONFIRMED'));
    await expect(
      service.create(
        {
          orderId: 7,
          reason: 'NOT_FIT',
          lines: [{ orderItemId: 11, quantity: 1 }],
        },
        owner,
      ),
    ).rejects.toThrow('Only completed orders can be returned');
  });

  it('counts earlier returns against what is left on the line', async () => {
    db.order.findFirst.mockResolvedValue(makeOrder('COMPLETED'));
    db.productReturnItem.findMany.mockResolvedValue([
      {
        orderItemId: 11,
        invoiceItemId: null,
        quantity: 1,
        amount: money('120'),
      },
    ]);
    await expect(
      service.create(
        {
          orderId: 7,
          reason: 'NOT_FIT',
          lines: [{ orderItemId: 11, quantity: 2 }],
        },
        owner,
      ),
    ).rejects.toThrow('Cannot return more than what is left on the line');
    expect(db.productReturn.create).not.toHaveBeenCalled();
  });

  it('refuses a line from another document', async () => {
    db.order.findFirst.mockResolvedValue(makeOrder('COMPLETED'));
    await expect(
      service.create(
        {
          orderId: 7,
          reason: 'DEFECT',
          lines: [{ orderItemId: 99, quantity: 1 }],
        },
        owner,
      ),
    ).rejects.toThrow('Every return line must belong to the returned document');
  });
});
