-- Dukungan varian produk (ukuran, kemasan, rasa) pada tabel products dan snapshot pada order_items.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS variant_group_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS variant_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_name_snapshot TEXT NOT NULL DEFAULT '';
