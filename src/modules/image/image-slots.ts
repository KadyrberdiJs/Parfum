import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ImageService } from './image.service';

// How one owner table links to its images. unlink() removes the link at a slot and returns how many rows it
// removed; the delete_unlinked_image trigger then drops the image and queues its file.
export type ImageSlotOwner = {
  ensureExists(transaction: Prisma.TransactionClient): Promise<void>;
  unlink(
    transaction: Prisma.TransactionClient,
    position: number,
  ): Promise<number>;
  link(
    transaction: Prisma.TransactionClient,
    imageId: number,
    position: number,
  ): Promise<void>;
};

// Single-image slots (a landing-page section's picture, a hero slide's two pictures, a gift package photo).
@Injectable()
export class ImageSlots {
  constructor(
    private prisma: PrismaService,
    private images: ImageService,
  ) {}

  // Stores the upload, swaps it into the slot in one transaction and queues background optimization.
  async replace(
    owner: ImageSlotOwner,
    position: number,
    file: Express.Multer.File | undefined,
  ) {
    if (!file)
      throw new BadRequestException('Attach an image in the "image" field');
    const [stored] = await this.images.storeUploads([file]);
    let imageId: number;
    try {
      imageId = await this.prisma.$transaction(async (transaction) => {
        await owner.ensureExists(transaction);
        await owner.unlink(transaction, position);
        const image = await transaction.image.create({
          data: stored,
          select: { id: true },
        });
        await owner.link(transaction, image.id, position);
        return image.id;
      });
    } catch (error) {
      await this.images.discard([stored]);
      throw error;
    }
    await this.images.enqueueOptimization([
      { imageId, storageKey: stored.storageKey },
    ]);
    await this.images.deleteQueuedFiles();
  }

  async clear(owner: ImageSlotOwner, position: number) {
    const removed = await this.prisma.$transaction(async (transaction) => {
      await owner.ensureExists(transaction);
      return owner.unlink(transaction, position);
    });
    if (removed === 0)
      throw new NotFoundException('There is no image in this slot');
    await this.images.deleteQueuedFiles();
  }

  // Call after deleting an owner: its links cascade, the trigger queues the files, this removes them.
  cleanUp() {
    return this.images.deleteQueuedFiles();
  }
}
