-- Migrasi 006: Pengaturan tata letak grid produk etalase (mobile & desktop) pada store_settings

ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS product_grid_columns_mobile SMALLINT NOT NULL DEFAULT 2 CHECK (product_grid_columns_mobile IN (1, 2, 3)),
  ADD COLUMN IF NOT EXISTS product_grid_columns_desktop SMALLINT NOT NULL DEFAULT 4 CHECK (product_grid_columns_desktop IN (2, 3, 4, 5));
