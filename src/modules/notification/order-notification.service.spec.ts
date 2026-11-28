import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import {
  OrderNotificationJobData,
  OrderNotificationService,
} from './order-notification.service';

describe('OrderNotificationService', () => {
  const db = { order: { findUnique: jest.fn() } };
  const telegram = { isEnabled: jest.fn(), sendMessage: jest.fn() };
  const queue = { addBulk: jest.fn() };
  let service: OrderNotificationService;

  beforeEach(() => {
    jest.resetAllMocks();
    telegram.isEnabled.mockReturnValue(true);
    queue.addBulk.mockResolvedValue([]);
    service = new OrderNotificationService(
      db as unknown as PrismaService,
      telegram,
      queue as unknown as Queue<OrderNotificationJobData>,
    );
  });

  it('queues one job per placed order with a stable job id', () => {
    service.notifyPlaced([77, 78]);

    expect(queue.addBulk).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'placed',
        data: { orderId: 77, event: 'placed' },
        opts: expect.objectContaining({ jobId: 'order-placed-77' }) as object,
      }),
      expect.objectContaining({
        data: { orderId: 78, event: 'placed' },
        opts: expect.objectContaining({ jobId: 'order-placed-78' }) as object,
      }),
    ]);
  });

  it('queues nothing when Telegram is not configured', () => {
    telegram.isEnabled.mockReturnValue(false);

    service.notifyCancelled(77);

    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('only logs when the queue is unreachable', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    queue.addBulk.mockRejectedValue(new Error('Redis is down'));

    service.notifyCancelled(77);
    await new Promise((resolve) => setImmediate(resolve));

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Redis is down'));
    warn.mockRestore();
  });

  it('skips orders that were deleted before the job ran', async () => {
    db.order.findUnique.mockResolvedValue(null);
    await service.sendOrderMessage({ orderId: 77, event: 'cancelled' });
    expect(telegram.sendMessage).not.toHaveBeenCalled();
  });
});
