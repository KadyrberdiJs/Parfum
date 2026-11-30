-- AlterTable
ALTER TABLE "images" ADD COLUMN "detail_url" TEXT,
ADD COLUMN "detail_storage_key" TEXT,
ADD COLUMN "card_url" TEXT,
ADD COLUMN "card_storage_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "images_detail_storage_key_key" ON "images"("detail_storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "images_card_storage_key_key" ON "images"("card_storage_key");

-- An image now has up to three files (full, detail, card); queue every one of them.
CREATE OR REPLACE FUNCTION "queue_image_file_deletion"() RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO "image_file_deletions" ("storage_key")
  SELECT "storage_key"
  FROM unnest(ARRAY[OLD."storage_key", OLD."detail_storage_key", OLD."card_storage_key"]) AS "storage_key"
  WHERE "storage_key" IS NOT NULL
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
