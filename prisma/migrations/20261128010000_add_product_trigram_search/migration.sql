CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "products_search_text_trgm_idx"
  ON "products" USING GIN ((COALESCE("brand", '') || ' ' || "name") gin_trgm_ops);
