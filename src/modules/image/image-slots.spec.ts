import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImageService } from './image.service';
import { ImageSlotOwner, ImageSlots } from './image-slots';

describe('ImageSlots', () => {
  const stored = {
    storageKey: 'images/new.png',
    url: '/uploads/images/new.png',
  };
  const tx = { image: { create: jest.fn() } };
  const prisma = { $transaction: jest.fn() };
  const images = {
    storeUploads: jest.fn(),
    discard: jest.fn(),
    enqueueOptimization: jest.fn(),
    deleteQueuedFiles: jest.fn(),
  };
  const owner = {
    ensureExists: jest.fn(),
    unlink: jest.fn(),
    link: jest.fn(),
  };
  const file = {
    originalname: 'a.png',
    buffer: Buffer.from('x'),
  } as Express.Multer.File;
  let slots: ImageSlots;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (client: unknown) => Promise<unknown>) => fn(tx),
    );
    images.storeUploads.mockResolvedValue([stored]);
    tx.image.create.mockResolvedValue({ id: 42 });
    owner.unlink.mockResolvedValue(1);
    slots = new ImageSlots(
      prisma as unknown as PrismaService,
      images as unknown as ImageService,
    );
  });

  it('swaps the old image out, links the new one and queues optimization', async () => {
    await slots.replace(owner, 1, file);

    expect(owner.unlink).toHaveBeenCalledWith(tx, 1);
    expect(tx.image.create).toHaveBeenCalledWith({
      data: stored,
      select: { id: true },
    });
    expect(owner.link).toHaveBeenCalledWith(tx, 42, 1);
    expect(images.enqueueOptimization).toHaveBeenCalledWith([
      { imageId: 42, storageKey: stored.storageKey },
    ]);
    expect(images.deleteQueuedFiles).toHaveBeenCalled();
  });

  it('removes the stored file when the owner is gone', async () => {
    owner.ensureExists.mockRejectedValue(new NotFoundException());

    await expect(
      slots.replace(owner as ImageSlotOwner, 0, file),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(images.discard).toHaveBeenCalledWith([stored]);
    expect(images.enqueueOptimization).not.toHaveBeenCalled();
  });

  it('requires a file and reports an empty slot', async () => {
    await expect(
      slots.replace(owner as ImageSlotOwner, 0, undefined),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(images.storeUploads).not.toHaveBeenCalled();

    owner.unlink.mockResolvedValue(0);
    await expect(
      slots.clear(owner as ImageSlotOwner, 0),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
