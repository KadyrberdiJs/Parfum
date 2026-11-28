-- Turkmen and Russian versions of customer-facing text. The original column keeps the English text,
-- and an empty translation falls back to it. Perfume products are not translated: their names and
-- descriptions are shown as entered. Orders copy the gift wrapping name at checkout like the English one.

ALTER TABLE "categories"
  ADD COLUMN "name_tk" TEXT,
  ADD COLUMN "name_ru" TEXT,
  ADD COLUMN "description_tk" TEXT,
  ADD COLUMN "description_ru" TEXT;

ALTER TABLE "collections"
  ADD COLUMN "name_tk" TEXT,
  ADD COLUMN "name_ru" TEXT,
  ADD COLUMN "description_tk" TEXT,
  ADD COLUMN "description_ru" TEXT;

ALTER TABLE "gift_packages"
  ADD COLUMN "name_tk" TEXT,
  ADD COLUMN "name_ru" TEXT,
  ADD COLUMN "description_tk" TEXT,
  ADD COLUMN "description_ru" TEXT;

ALTER TABLE "home_sections"
  ADD COLUMN "eyebrow_tk" TEXT,
  ADD COLUMN "eyebrow_ru" TEXT,
  ADD COLUMN "title_tk" TEXT,
  ADD COLUMN "title_ru" TEXT,
  ADD COLUMN "body_tk" TEXT,
  ADD COLUMN "body_ru" TEXT,
  ADD COLUMN "link_label_tk" TEXT,
  ADD COLUMN "link_label_ru" TEXT;

ALTER TABLE "home_section_items"
  ADD COLUMN "eyebrow_tk" TEXT,
  ADD COLUMN "eyebrow_ru" TEXT,
  ADD COLUMN "title_tk" TEXT,
  ADD COLUMN "title_ru" TEXT,
  ADD COLUMN "body_tk" TEXT,
  ADD COLUMN "body_ru" TEXT,
  ADD COLUMN "link_label_tk" TEXT,
  ADD COLUMN "link_label_ru" TEXT;

ALTER TABLE "announcements"
  ADD COLUMN "text_tk" TEXT,
  ADD COLUMN "text_ru" TEXT;

ALTER TABLE "orders"
  ADD COLUMN "gift_package_name_tk" TEXT,
  ADD COLUMN "gift_package_name_ru" TEXT;
