-- Migrasi 003: Ulasan hanya 1 kali per pembelian selesai (tidak bisa diedit; beli lagi untuk memberi ulasan baru)

ALTER TABLE product_reviews
  DROP CONSTRAINT IF EXISTS product_reviews_product_id_user_id_key;

ALTER TABLE product_reviews
  ADD CONSTRAINT product_reviews_product_user_order_key UNIQUE (product_id, user_id, order_id);
