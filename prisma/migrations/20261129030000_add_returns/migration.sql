-- CreateEnum
CREATE TYPE "ReturnKind" AS ENUM ('CUSTOMER', 'SUPPLIER');

-- CreateEnum
CREATE TYPE "ReturnReason" AS ENUM ('DEFECT', 'NOT_FIT', 'OUR_MISTAKE', 'OTHER');

-- CreateEnum
CREATE TYPE "ReturnStatus" AS ENUM ('POSTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "return_id" INTEGER;

-- CreateTable
CREATE TABLE "returns" (
    "id" SERIAL NOT NULL,
    "shop_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "ReturnKind" NOT NULL,
    "order_id" INTEGER,
    "invoice_id" INTEGER,
    "reason" "ReturnReason" NOT NULL,
    "status" "ReturnStatus" NOT NULL DEFAULT 'POSTED',
    "total" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "created_by_id" INTEGER NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_items" (
    "id" SERIAL NOT NULL,
    "return_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "order_item_id" INTEGER,
    "invoice_item_id" INTEGER,
    "quantity" INTEGER NOT NULL,
    "quantity_ml" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "restock" BOOLEAN NOT NULL,

    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "returns_shop_id_id_idx" ON "returns"("shop_id", "id");

-- CreateIndex
CREATE INDEX "returns_order_id_idx" ON "returns"("order_id");

-- CreateIndex
CREATE INDEX "returns_invoice_id_idx" ON "returns"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "returns_shop_id_code_key" ON "returns"("shop_id", "code");

-- CreateIndex
CREATE INDEX "return_items_return_id_idx" ON "return_items"("return_id");

-- CreateIndex
CREATE INDEX "return_items_order_item_id_idx" ON "return_items"("order_item_id");

-- CreateIndex
CREATE INDEX "return_items_invoice_item_id_idx" ON "return_items"("invoice_item_id");

-- CreateIndex
CREATE INDEX "payments_return_id_idx" ON "payments"("return_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_invoice_item_id_fkey" FOREIGN KEY ("invoice_item_id") REFERENCES "invoice_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" DROP CONSTRAINT "payments_single_target";
ALTER TABLE "payments" ADD CONSTRAINT "payments_single_target"
  CHECK (num_nonnulls("order_id", "invoice_id", "return_id") = 1);

ALTER TABLE "returns"
  ADD CONSTRAINT "returns_total_positive" CHECK ("total" > 0),
  ADD CONSTRAINT "returns_source_matches_kind" CHECK (
    ("kind" = 'CUSTOMER' AND "order_id" IS NOT NULL AND "invoice_id" IS NULL) OR
    ("kind" = 'SUPPLIER' AND "invoice_id" IS NOT NULL AND "order_id" IS NULL)
  );

ALTER TABLE "return_items"
  ADD CONSTRAINT "return_items_quantity_positive" CHECK ("quantity" > 0 AND "quantity_ml" > 0),
  ADD CONSTRAINT "return_items_amount_nonnegative" CHECK ("amount" >= 0),
  ADD CONSTRAINT "return_items_single_source" CHECK (num_nonnulls("order_item_id", "invoice_item_id") = 1);
