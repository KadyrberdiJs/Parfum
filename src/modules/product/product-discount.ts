import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';

export interface DiscountSchedule {
  discountPercent?: number | null;
  discountStartsAt?: Date | null;
  discountEndsAt?: Date | null;
}

export interface DiscountInput {
  discountPercent?: number | null;
  discountStartsAt?: string | null;
  discountEndsAt?: string | null;
}

export function getActiveDiscountPercent(
  schedule: DiscountSchedule,
  now = new Date(),
): number | null {
  const percent = schedule.discountPercent;
  if (!percent || percent < 1 || percent > 99) return null;
  if (schedule.discountStartsAt && now < schedule.discountStartsAt) return null;
  if (schedule.discountEndsAt && now >= schedule.discountEndsAt) return null;
  return percent;
}

export function calculateDiscountedPrice(
  price: Prisma.Decimal,
  discountPercent: number | null,
): Prisma.Decimal {
  if (!discountPercent) return price;
  const multiplier = new Prisma.Decimal(100 - discountPercent).div(100);
  return price.mul(multiplier).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function parseDiscountFields(input: DiscountInput): {
  discountPercent: number | null;
  discountStartsAt: Date | null;
  discountEndsAt: Date | null;
} {
  const discountPercent = input.discountPercent ?? null;
  const discountStartsAt = input.discountStartsAt
    ? new Date(input.discountStartsAt)
    : null;
  const discountEndsAt = input.discountEndsAt
    ? new Date(input.discountEndsAt)
    : null;
  validateDiscountSchedule({
    discountPercent,
    discountStartsAt,
    discountEndsAt,
  });
  return { discountPercent, discountStartsAt, discountEndsAt };
}

export function mergeDiscountUpdate(
  existing: DiscountSchedule,
  input: DiscountInput,
): {
  discountPercent?: number | null;
  discountStartsAt?: Date | null;
  discountEndsAt?: Date | null;
} {
  if (input.discountPercent === null) {
    if (input.discountStartsAt || input.discountEndsAt) {
      throw new BadRequestException(
        'Discount dates require a discount percentage',
      );
    }
    return {
      discountPercent: null,
      discountStartsAt: null,
      discountEndsAt: null,
    };
  }

  const nextPercent =
    input.discountPercent !== undefined
      ? input.discountPercent
      : (existing.discountPercent ?? null);
  const nextStartsAt = parseOptionalDateUpdate(
    input.discountStartsAt,
    existing.discountStartsAt ?? null,
  );
  const nextEndsAt = parseOptionalDateUpdate(
    input.discountEndsAt,
    existing.discountEndsAt ?? null,
  );

  validateDiscountSchedule({
    discountPercent: nextPercent,
    discountStartsAt: nextStartsAt,
    discountEndsAt: nextEndsAt,
  });

  const changes: {
    discountPercent?: number | null;
    discountStartsAt?: Date | null;
    discountEndsAt?: Date | null;
  } = {};
  if (input.discountPercent !== undefined) {
    changes.discountPercent = nextPercent;
  }
  if (input.discountStartsAt !== undefined) {
    changes.discountStartsAt = nextStartsAt;
  }
  if (input.discountEndsAt !== undefined) {
    changes.discountEndsAt = nextEndsAt;
  }
  return changes;
}

export function validateDiscountSchedule(schedule: DiscountSchedule): void {
  const hasPercent =
    schedule.discountPercent !== null && schedule.discountPercent !== undefined;
  const hasDates = Boolean(
    schedule.discountStartsAt || schedule.discountEndsAt,
  );
  if (!hasPercent && hasDates) {
    throw new BadRequestException(
      'Discount dates require a discount percentage',
    );
  }
  if (
    schedule.discountStartsAt &&
    schedule.discountEndsAt &&
    schedule.discountEndsAt <= schedule.discountStartsAt
  ) {
    throw new BadRequestException('Discount end date must be after start date');
  }
}

export function hasDiscountInput(input: DiscountInput): boolean {
  return (
    input.discountPercent !== undefined ||
    input.discountStartsAt !== undefined ||
    input.discountEndsAt !== undefined
  );
}

function parseOptionalDateUpdate(
  value: string | null | undefined,
  fallback: Date | null,
): Date | null {
  if (value === undefined) return fallback;
  return value ? new Date(value) : null;
}
