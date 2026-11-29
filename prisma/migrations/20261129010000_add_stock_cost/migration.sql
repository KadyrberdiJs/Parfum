-- CreateEnum
CREATE TYPE "StockCostSource" AS ENUM ('OPENING', 'INVOICE', 'ORDER', 'RETURN', 'ADJUSTMENT', 'REVALUE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockMovementType" ADD VALUE 'PURCHASE';
ALTER TYPE "StockMovementType" ADD VALUE 'SUPPLIER_RETURN';

-- CreateTable
CREATE TABLE "stock_costs" (
    "product_id" INTEGER NOT NULL,
    "quantity_ml" INTEGER NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_costs_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "stock_cost_moves" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "source" "StockCostSource" NOT NULL,
    "source_id" INTEGER NOT NULL,
    "source_item_id" INTEGER,
    "quantity_ml" INTEGER NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "is_void" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_cost_moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_cost_moves_product_id_id_idx" ON "stock_cost_moves"("product_id", "id");

-- CreateIndex
CREATE INDEX "stock_cost_moves_source_source_id_idx" ON "stock_cost_moves"("source", "source_id");

-- CreateIndex
CREATE INDEX "stock_cost_moves_source_item_id_idx" ON "stock_cost_moves"("source_item_id");

-- AddForeignKey
ALTER TABLE "stock_costs" ADD CONSTRAINT "stock_costs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_cost_moves" ADD CONSTRAINT "stock_cost_moves_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Compared as text: Postgres cannot use enum values added in the same transaction.
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_direction";
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_direction" CHECK (
  ("type"::text IN ('REFILL', 'RETURN', 'PURCHASE') AND "delta_ml" > 0) OR
  ("type"::text IN ('SALE', 'SPILLAGE', 'SUPPLIER_RETURN') AND "delta_ml" < 0) OR
  ("type"::text = 'CORRECTION' AND "delta_ml" <> 0)
);

ALTER TABLE "stock_costs"
  ADD CONSTRAINT "stock_costs_quantity_nonnegative" CHECK ("quantity_ml" >= 0),
  ADD CONSTRAINT "stock_costs_value_nonnegative" CHECK ("value" >= 0);

-- Stock already on the shelf has no known cost yet; POST /stock-cost/:productId/revalue sets it.
INSERT INTO "stock_cost_moves" ("product_id", "source", "source_id", "quantity_ml", "value")
SELECT "id", 'OPENING', "id", "stock_ml", 0 FROM "products" WHERE "stock_ml" > 0;

INSERT INTO "stock_costs" ("product_id", "quantity_ml", "value", "updated_at")
SELECT "id", "stock_ml", 0, CURRENT_TIMESTAMP FROM "products";
