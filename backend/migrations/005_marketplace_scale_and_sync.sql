-- Migrasi 005: Sinkronisasi skema penuh (varian, HPP/profit, foto ulasan, venue, jam buka)
-- serta penguatan indeks & constraint untuk skala ratusan ribu pengguna aktif.

CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 1. Sinkronisasi kolom categories (tujuan belanja / venue)
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS venue_slug TEXT NOT NULL DEFAULT 'kios-sembako';

CREATE INDEX IF NOT EXISTS idx_categories_venue_active
  ON categories (venue_slug, is_active, sort_order ASC, name ASC);

-- 2. Sinkronisasi kolom products (HPP, venue, estimasi pengantaran, varian)
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS cost_price_idr BIGINT NOT NULL DEFAULT 0 CHECK (cost_price_idr >= 0),
  ADD COLUMN IF NOT EXISTS venue_slug TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS estimated_delivery_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_group_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Sinkronisasi kolom order_items (snapshot varian, foto produk, dan HPP saat checkout)
ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS variant_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_name_snapshot TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS product_image_snapshot TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cost_price_idr_snapshot BIGINT NOT NULL DEFAULT 0 CHECK (cost_price_idr_snapshot >= 0);

-- 4. Sinkronisasi kolom product_reviews (lampiran foto ulasan terverifikasi)
ALTER TABLE product_reviews
  ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 5. Sinkronisasi kolom store_settings (logo URL & jam operasional toko)
ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS logo_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS operating_days JSONB NOT NULL DEFAULT '["Senin","Selasa","Rabu","Kamis","Jumat","Sabtu","Minggu"]'::jsonb,
  ADD COLUMN IF NOT EXISTS operating_open_time TEXT NOT NULL DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS operating_close_time TEXT NOT NULL DEFAULT '20:00';

-- 6. Jamin setiap pengguna maksimal memiliki 1 alamat utama (is_primary = TRUE)
WITH ranked_primary AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY updated_at DESC, created_at DESC, id DESC) AS rn
  FROM addresses
  WHERE is_primary = TRUE
)
UPDATE addresses a
SET is_primary = FALSE
FROM ranked_primary rp
WHERE a.id = rp.id AND rp.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_single_primary
  ON addresses (user_id)
  WHERE is_primary = TRUE;

-- 7. Indeks skala besar (pencarian cepat, filter katalog aktif, dan agregasi pesanan)
CREATE INDEX IF NOT EXISTS idx_products_active_instock_featured
  ON products (is_featured DESC, created_at DESC)
  WHERE is_active = TRUE AND stock > 0;

CREATE INDEX IF NOT EXISTS idx_products_venue_active
  ON products (venue_slug, is_active)
  WHERE venue_slug <> '';

CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON products USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_desc_trgm
  ON products USING gin (description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_orders_number_trgm
  ON orders USING gin (order_number gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_orders_recipient_trgm
  ON orders USING gin (recipient_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_order_items_product_order
  ON order_items (product_id, order_id);

CREATE INDEX IF NOT EXISTS idx_product_reviews_product_user
  ON product_reviews (product_id, user_id, created_at DESC);
