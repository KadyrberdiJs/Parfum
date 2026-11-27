BEGIN;

-- Collections: curated product groups that cut across categories ("Perfumes for Winter").
CREATE TABLE "collections" (
  "id" SERIAL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug");

CREATE TABLE "product_collections" (
  "collection_id" INTEGER NOT NULL,
  "product_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "product_collections_pkey" PRIMARY KEY ("collection_id", "product_id"),
  CONSTRAINT "product_collections_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_collections_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "product_collections_product_id_idx" ON "product_collections"("product_id");

-- Editable landing page.
CREATE TYPE "HomeSectionType" AS ENUM ('HERO', 'PRODUCT_TABS', 'TILES', 'FEATURED', 'EDITORIAL', 'GIFTS', 'SERVICES');

CREATE TABLE "home_sections" (
  "id" SERIAL PRIMARY KEY,
  "type" "HomeSectionType" NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "eyebrow" TEXT,
  "title" TEXT,
  "body" TEXT,
  "link_label" TEXT,
  "link_url" TEXT,
  "category_id" INTEGER REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "collection_id" INTEGER REFERENCES "collections"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "home_sections_position_idx" ON "home_sections"("position");

CREATE TABLE "home_section_items" (
  "id" SERIAL PRIMARY KEY,
  "section_id" INTEGER NOT NULL REFERENCES "home_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "eyebrow" TEXT,
  "title" TEXT,
  "body" TEXT,
  "link_label" TEXT,
  "link_url" TEXT,
  "category_id" INTEGER REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "collection_id" INTEGER REFERENCES "collections"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "home_section_items_section_id_position_idx" ON "home_section_items"("section_id", "position");

CREATE TABLE "home_section_images" (
  "section_id" INTEGER NOT NULL,
  "image_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "home_section_images_pkey" PRIMARY KEY ("section_id", "image_id"),
  CONSTRAINT "home_section_images_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "home_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "home_section_images_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "home_section_images_section_id_position_key" ON "home_section_images"("section_id", "position");
CREATE INDEX "home_section_images_image_id_idx" ON "home_section_images"("image_id");

CREATE TABLE "home_item_images" (
  "item_id" INTEGER NOT NULL,
  "image_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "home_item_images_pkey" PRIMARY KEY ("item_id", "image_id"),
  CONSTRAINT "home_item_images_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "home_section_items"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "home_item_images_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "home_item_images_item_id_position_key" ON "home_item_images"("item_id", "position");
CREATE INDEX "home_item_images_image_id_idx" ON "home_item_images"("image_id");

CREATE TABLE "announcements" (
  "id" SERIAL PRIMARY KEY,
  "text" TEXT NOT NULL,
  "link_url" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "announcements_position_idx" ON "announcements"("position");

-- Gift wrapping offered at checkout.
CREATE TABLE "gift_packages" (
  "id" SERIAL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "price" DECIMAL(10, 2) NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "gift_package_images" (
  "gift_package_id" INTEGER NOT NULL,
  "image_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "gift_package_images_pkey" PRIMARY KEY ("gift_package_id", "image_id"),
  CONSTRAINT "gift_package_images_gift_package_id_fkey" FOREIGN KEY ("gift_package_id") REFERENCES "gift_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "gift_package_images_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "gift_package_images_gift_package_id_position_key" ON "gift_package_images"("gift_package_id", "position");
CREATE INDEX "gift_package_images_image_id_idx" ON "gift_package_images"("image_id");

ALTER TABLE "orders"
  ADD COLUMN "gift_package_id" INTEGER REFERENCES "gift_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD COLUMN "gift_package_name" TEXT,
  ADD COLUMN "gift_fee" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "gift_recipient" TEXT,
  ADD COLUMN "gift_message" TEXT;

-- An image is shared by its owners' link tables; drop it only once no link of any kind remains.
CREATE OR REPLACE FUNCTION "delete_unlinked_image"() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "product_images" WHERE "image_id" = OLD."image_id")
    AND NOT EXISTS (SELECT 1 FROM "home_section_images" WHERE "image_id" = OLD."image_id")
    AND NOT EXISTS (SELECT 1 FROM "home_item_images" WHERE "image_id" = OLD."image_id")
    AND NOT EXISTS (SELECT 1 FROM "gift_package_images" WHERE "image_id" = OLD."image_id") THEN
    DELETE FROM "images" WHERE "id" = OLD."image_id";
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "home_section_images_delete_unlinked_image"
AFTER DELETE ON "home_section_images"
FOR EACH ROW EXECUTE FUNCTION "delete_unlinked_image"();

CREATE TRIGGER "home_item_images_delete_unlinked_image"
AFTER DELETE ON "home_item_images"
FOR EACH ROW EXECUTE FUNCTION "delete_unlinked_image"();

CREATE TRIGGER "gift_package_images_delete_unlinked_image"
AFTER DELETE ON "gift_package_images"
FOR EACH ROW EXECUTE FUNCTION "delete_unlinked_image"();

COMMIT;
