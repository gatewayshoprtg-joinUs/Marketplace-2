-- Migrasi Awal Database PostgreSQL (Supabase) — Pasar Lokal
-- Jalankan di Supabase SQL Editor atau menggunakan psql / golang-migrate.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Fungsi otomatis pembaruan kolom updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Tabel profiles (menyimpan profil pengguna dari Supabase Auth)
-- Role default selalu 'buyer'. Hak admin hanya divalidasi oleh backend via ADMIN_EMAIL.
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'buyer' CHECK (role IN ('buyer', 'admin')),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles (LOWER(email));

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Tabel addresses (alamat tersimpan pembeli, hanya boleh diakses pemilik & admin)
CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Rumah',
  recipient_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  province TEXT NOT NULL,
  regency TEXT NOT NULL,
  district TEXT NOT NULL,
  village TEXT NOT NULL,
  street_address TEXT NOT NULL,
  house_number TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses (user_id);

CREATE TRIGGER trg_addresses_updated_at
  BEFORE UPDATE ON addresses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Tabel categories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  icon_name TEXT NOT NULL DEFAULT 'package',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories (slug);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Tabel products (harga dalam Rupiah integer BIGINT, stok integer >= 0)
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  price_idr BIGINT NOT NULL CHECK (price_idr > 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  unit TEXT NOT NULL DEFAULT 'pcs',
  image_url TEXT NOT NULL DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category_active ON products (category_id, is_active);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products (is_featured, is_active);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Tabel store_settings (konfigurasi toko tunggal & tarif ongkir)
-- Koordinat toko dan nomor WhatsApp sengaja tidak diisi paksa (admin wajib mengatur sebelum operasional penuh).
CREATE TABLE IF NOT EXISTS store_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  store_name TEXT NOT NULL DEFAULT 'Pasar Lokal',
  logo_text TEXT NOT NULL DEFAULT 'Pasar Lokal',
  primary_color TEXT NOT NULL DEFAULT '#EA580C',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  store_address TEXT NOT NULL DEFAULT '',
  regency_name TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  service_radius_km DOUBLE PRECISION NOT NULL DEFAULT 15 CHECK (service_radius_km > 0),
  base_shipping_fee_idr BIGINT NOT NULL DEFAULT 5000 CHECK (base_shipping_fee_idr >= 0),
  per_km_fee_idr BIGINT NOT NULL DEFAULT 2500 CHECK (per_km_fee_idr >= 0),
  round_up_km BOOLEAN NOT NULL DEFAULT TRUE,
  provisional_shipping_fee_idr BIGINT NOT NULL DEFAULT 0 CHECK (provisional_shipping_fee_idr >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO store_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TRIGGER trg_store_settings_updated_at
  BEFORE UPDATE ON store_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. Tabel orders (pembayaran COD saja, snapshot alamat & total tersimpan tetap)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'menunggu_konfirmasi' CHECK (
    status IN (
      'menunggu_konfirmasi',
      'dikonfirmasi',
      'disiapkan',
      'dalam_pengantaran',
      'selesai',
      'dibatalkan'
    )
  ),
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  province TEXT NOT NULL,
  regency TEXT NOT NULL,
  district TEXT NOT NULL,
  village TEXT NOT NULL,
  street_address TEXT NOT NULL,
  house_number TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  courier_note TEXT NOT NULL DEFAULT '',
  route_distance_km DOUBLE PRECISION,
  shipping_status TEXT NOT NULL DEFAULT 'calculated' CHECK (
    shipping_status IN ('calculated', 'pending_confirmation', 'confirmed_by_admin')
  ),
  shipping_note TEXT NOT NULL DEFAULT '',
  subtotal_idr BIGINT NOT NULL CHECK (subtotal_idr > 0),
  shipping_fee_idr BIGINT NOT NULL CHECK (shipping_fee_idr >= 0),
  total_cod_idr BIGINT NOT NULL CHECK (total_cod_idr > 0),
  cod_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id_created ON orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders (order_number);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. Tabel order_items (snapshot nama & harga produk saat checkout)
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  unit_snapshot TEXT NOT NULL,
  price_idr_snapshot BIGINT NOT NULL CHECK (price_idr_snapshot > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  subtotal_idr BIGINT NOT NULL CHECK (subtotal_idr > 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);

-- 8. Tabel order_status_history (audit perubahan status pesanan)
CREATE TABLE IF NOT EXISTS order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  old_status TEXT NOT NULL DEFAULT '',
  new_status TEXT NOT NULL,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL CHECK (actor_role IN ('buyer', 'admin', 'system')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history (order_id, created_at ASC);

-- Catatan Keamanan Supabase RLS:
-- Aktifkan RLS agar akses anon key dari browser tidak bisa membaca/mengubah tabel langsung.
-- Backend Go terhubung via kredensial server PostgreSQL atau service role yang melewati pembatasan client.
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
