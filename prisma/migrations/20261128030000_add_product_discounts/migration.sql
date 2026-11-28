ALTER TABLE "products"
  ADD COLUMN "discount_percent" INTEGER,
  ADD COLUMN "discount_starts_at" TIMESTAMP(3),
  ADD COLUMN "discount_ends_at" TIMESTAMP(3);

ALTER TABLE "products"
  ADD CONSTRAINT "products_discount_percent_range"
  CHECK ("discount_percent" IS NULL OR ("discount_percent" >= 1 AND "discount_percent" <= 99));

ALTER TABLE "products"
  ADD CONSTRAINT "products_discount_window_valid"
  CHECK (
    "discount_starts_at" IS NULL
    OR "discount_ends_at" IS NULL
    OR "discount_ends_at" > "discount_starts_at"
  );

ALTER TABLE "order_items"
  ADD COLUMN "original_unit_price" DECIMAL(10, 2),
  ADD COLUMN "discount_percent" INTEGER;

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_discount_percent_range"
  CHECK ("discount_percent" IS NULL OR ("discount_percent" >= 1 AND "discount_percent" <= 99));
