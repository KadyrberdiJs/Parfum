import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { ImageStorage, StoredFile } from './image-storage';

export const IMAGE_OPTIMIZATION_QUEUE = 'image-optimization';
export const OPTIMIZE_IMAGE_JOB = 'optimize';
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;

export type OptimizeImageJobData = {
  imageId: number;
  storageKey: string;
};

type ImageVersions = { full: StoredFile; detail: StoredFile; card: StoredFile };

// Full screen on a desktop monitor (lightbox, hero banner).
const FULL_SIDE_PX = 1920;
// Product page photo: full phone width at 3x density, half a laptop screen at 2x.
const DETAIL_SIDE_PX = 1200;
// Product cards, search and cart: a phone grid column at 3x, a desktop grid column at 2x.
const CARD_SIDE_PX = 600;
const AVIF_QUALITY = 65;
// sharp reports AVIF input as "heif".
const ACCEPTED_INPUT_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);
const OPTIMIZATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: true,
  removeOnFail: { count: 100 },
} as const;

@Injectable()
export class ImageService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ImageService.name);

  constructor(
    private prisma: PrismaService,
    private storage: ImageStorage,
    @InjectQueue(IMAGE_OPTIMIZATION_QUEUE)
    private optimizationQueue: Queue<OptimizeImageJobData>,
  ) {}

  // Catches up on files whose images were deleted while the app was down.
  onApplicationBootstrap() {
    return this.deleteQueuedFiles();
  }

  // Validates every upload before writing anything, so one bad file stores nothing.
  async storeUploads(files: Express.Multer.File[]) {
    const validatedUploads: { buffer: Buffer; extension: string }[] = [];
    for (const file of files) {
      const extension = await this.detectSupportedExtension(file);
      validatedUploads.push({ buffer: file.buffer, extension });
    }

    const storedFiles: StoredFile[] = [];
    try {
      for (const upload of validatedUploads) {
        storedFiles.push(
          await this.storage.save(upload.buffer, upload.extension),
        );
      }
    } catch (error) {
      await this.discard(storedFiles);
      throw error;
    }
    return storedFiles;
  }

  async enqueueOptimization(images: OptimizeImageJobData[]) {
    if (images.length === 0) return;
    try {
      await this.optimizationQueue.addBulk(
        images.map((image) => ({
          name: OPTIMIZE_IMAGE_JOB,
          data: image,
          opts: {
            ...OPTIMIZATION_JOB_OPTIONS,
            jobId: `optimize-image-${image.imageId}`,
          },
        })),
      );
    } catch (error) {
      this.logger.warn(
        `Could not enqueue image optimization jobs: ${String(error)}`,
      );
    }
  }

  // Saves full, detail and card AVIF versions of a stored upload and atomically swaps them into the DB row.
  async optimizeStoredImage({ imageId, storageKey }: OptimizeImageJobData) {
    const image = await this.prisma.image.findFirst({
      where: { id: imageId, storageKey },
      select: { id: true },
    });
    if (!image) return;

    const rawContent = await this.storage.read(storageKey);
    if (!rawContent) return;

    const versions = await this.saveVersions(rawContent);
    const wasUpdated = await this.replaceImageReference(
      imageId,
      storageKey,
      versions,
    );
    if (!wasUpdated) {
      await this.discard(Object.values(versions));
      return;
    }

    await this.removeReplacedFile(storageKey);
  }

  // Removes stored files that never made it into the database.
  async discard(storedFiles: StoredFile[]) {
    await Promise.all(
      storedFiles.map((file) => this.storage.delete(file.storageKey)),
    );
  }

  // Removes the files of deleted images. A database trigger queues them, so cascaded deletes are covered too.
  // Failures are only logged: the image rows are already gone and the queue is retried on the next call.
  async deleteQueuedFiles() {
    try {
      const queuedFiles = await this.prisma.imageFileDeletion.findMany();
      for (const { storageKey } of queuedFiles) {
        await this.storage.delete(storageKey);
        await this.prisma.imageFileDeletion.delete({ where: { storageKey } });
      }
    } catch (error) {
      this.logger.warn(`Could not delete queued image files: ${String(error)}`);
    }
  }

  private async saveVersions(content: Buffer): Promise<ImageVersions> {
    const savedFiles: StoredFile[] = [];
    const saveVersion = async (maxSidePx: number) => {
      const resizedContent = await this.encodeAvif(content, maxSidePx);
      const file = await this.storage.save(resizedContent, 'avif');
      savedFiles.push(file);
      return file;
    };
    try {
      return {
        full: await saveVersion(FULL_SIDE_PX),
        detail: await saveVersion(DETAIL_SIDE_PX),
        card: await saveVersion(CARD_SIDE_PX),
      };
    } catch (error) {
      await this.discard(savedFiles);
      throw error;
    }
  }

  private async replaceImageReference(
    imageId: number,
    previousStorageKey: string,
    versions: ImageVersions,
  ) {
    try {
      const { count } = await this.prisma.image.updateMany({
        where: { id: imageId, storageKey: previousStorageKey },
        data: {
          url: versions.full.url,
          storageKey: versions.full.storageKey,
          detailUrl: versions.detail.url,
          detailStorageKey: versions.detail.storageKey,
          cardUrl: versions.card.url,
          cardStorageKey: versions.card.storageKey,
        },
      });
      return count > 0;
    } catch (error) {
      await this.discard(Object.values(versions));
      throw error;
    }
  }

  private async removeReplacedFile(storageKey: string) {
    try {
      await this.storage.delete(storageKey);
    } catch (error) {
      this.logger.warn(
        `Could not delete original image ${storageKey}: ${String(error)}`,
      );
      await this.prisma.imageFileDeletion
        .upsert({
          where: { storageKey },
          create: { storageKey },
          update: {},
        })
        .catch((queueError: unknown) => {
          this.logger.warn(
            `Could not queue replaced image ${storageKey} for deletion: ${String(queueError)}`,
          );
        });
    }
  }

  private encodeAvif(content: Buffer, maxSidePx: number) {
    return sharp(content)
      .rotate()
      .resize({
        width: maxSidePx,
        height: maxSidePx,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .avif({ quality: AVIF_QUALITY })
      .toBuffer();
  }

  private async detectSupportedExtension(file: Express.Multer.File) {
    const metadata = await sharp(file.buffer)
      .metadata()
      .catch(() => undefined);
    if (!metadata?.format || !ACCEPTED_INPUT_FORMATS.has(metadata.format)) {
      throw new BadRequestException(
        `${file.originalname} must be a JPEG, PNG, WebP or AVIF image`,
      );
    }
    if (metadata.format === 'jpeg') return 'jpg';
    if (metadata.format === 'heif') {
      return metadata.compression === 'hevc' ? 'heic' : 'avif';
    }
    return metadata.format;
  }
}
