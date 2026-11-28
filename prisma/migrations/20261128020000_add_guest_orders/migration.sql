ALTER TABLE "orders" ADD COLUMN "guest_token_hash" TEXT;

CREATE INDEX "orders_guest_token_hash_id_idx" ON "orders"("guest_token_hash", "id");
