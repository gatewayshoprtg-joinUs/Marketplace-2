KONFIRMASI KOLOM ASLI DATABASE SUPABASE (project rmstore)
Diverifikasi langsung dari information_schema dan pg_proc. Pakai daftar ini
apa adanya. Jika ada field di kode yang tidak ada di sini, JANGAN asumsi,
laporkan ke saya.

=====================================================================
1. categories
=====================================================================
Semua kolom yang Anda sebut ADA:
  id (uuid), name (text, wajib), slug (text), icon_name (text),
  venue_slug (text), sort_order (int, wajib), is_active (bool, wajib),
  created_at, updated_at

Select yang disarankan:
  select('id,name,slug,icon_name,venue_slug,sort_order,is_active')

=====================================================================
2. products
=====================================================================
avg_rating, review_count, sold_count, created_at, updated_at: SEMUA ADA.

Daftar kolom lengkap:
  id, seller_id, category_id, venue_slug, name, slug, description,
  price (numeric), price_idr (bigint), cost_price_idr (bigint, wajib),
  stock (int), weight_gram (int), unit, image_paths (text[], wajib),
  image_url (text, LEGACY), estimated_delivery_text, variant_group_name,
  variant_note, variants (jsonb array, wajib), is_featured (bool),
  is_active (bool), avg_rating (float), review_count (int), sold_count (int),
  created_at, updated_at

Aturan:
- Tulis HANYA price dan image_paths. price_idr dan image_url disinkronkan
  otomatis oleh trigger trg_products_sync. Jangan ditulis dari klien.
- Baca harga dengan: price (numeric). Boleh juga price_idr, nilainya sama.
- cost_price_idr adalah harga modal. HANYA diselect di halaman admin.
  JANGAN masuk ke select untuk pembeli (daftar produk, detail produk).

Select daftar produk untuk pembeli:
  id,name,slug,price,stock,unit,image_paths,venue_slug,category_id,
  is_featured,avg_rating,review_count,sold_count,variants,variant_group_name,
  variant_note,estimated_delivery_text,weight_gram,created_at

Select detail produk: tambahkan description.
Select admin: tambahkan cost_price_idr, seller_id, is_active, updated_at.

=====================================================================
3. orders
=====================================================================
Tabel orders punya kolom ganda (warisan skema lama). Pakai yang bertanda [PAKAI].

Kolom lengkap:
  id, order_number, status, payment_method, delivery_method,
  buyer_id [PAKAI untuk filter pembeli], user_id (sama dengan buyer_id,
  disinkronkan trigger), seller_id,
  recipient_name, recipient_phone [PAKAI], province, city, regency,
  district, village, postal_code, address_detail, street_address,
  house_number, landmark, latitude, longitude,
  address (jsonb, wajib, salinan alamat),
  notes [PAKAI], courier_note (tambahan, bisa kosong),
  subtotal_idr [PAKAI], shipping_fee_idr [PAKAI], total_cod_idr [PAKAI]
    (semuanya bigint rupiah),
  subtotal / subtotal_amount / shipping_fee / total / total_amount
    (numeric, LEGACY, terisi otomatis oleh RPC, jangan dibaca),
  route_distance_km, shipping_status, shipping_note, tracking_number,
  cancel_reason, cod_confirmed (bool), created_at, updated_at

Jawaban untuk pertanyaan Anda:
  user_id vs buyer_id         -> pakai buyer_id (RLS memakai buyer_id)
  recipient_phone vs phone    -> recipient_phone
  notes vs courier_note       -> notes (courier_note opsional, boleh null)
  subtotal_idr vs subtotal_amount -> subtotal_idr
  shipping_fee_idr vs shipping_fee -> shipping_fee_idr
  total_cod_idr vs total_amount -> total_cod_idr
  route_distance_km, shipping_status, shipping_note, cancel_reason,
  tracking_number, house_number, landmark, latitude, longitude,
  postal_code, created_at, updated_at -> SEMUA ADA

Select daftar pesanan (ringan):
  id,order_number,status,buyer_id,seller_id,recipient_name,recipient_phone,
  subtotal_idr,shipping_fee_idr,total_cod_idr,shipping_status,
  route_distance_km,cancel_reason,tracking_number,created_at,updated_at

Select detail pesanan: tambahkan notes, courier_note, shipping_note, province,
regency, district, village, postal_code, address_detail, street_address,
house_number, landmark, latitude, longitude, payment_method, delivery_method,
cod_confirmed.

=====================================================================
4. order_items
=====================================================================
Juga ada kolom ganda. Yang dipakai:
  id, order_id, product_id (bisa null jika produk dihapus),
  qty [PAKAI] (quantity = salinan, isinya sama),
  product_name_snapshot, product_image_snapshot, unit_snapshot,
  variant_id, variant_name_snapshot,
  price_idr_snapshot [PAKAI] (bigint),
  cost_price_idr_snapshot (bigint, hanya untuk admin),
  subtotal_idr [PAKAI] (bigint)

Kolom LEGACY (jangan dibaca): product_name, price, price_snapshot,
quantity, subtotal.

Jawaban untuk pertanyaan Anda:
  qty vs quantity -> qty
  price_snapshot vs price_idr_snapshot -> price_idr_snapshot
  subtotal vs subtotal_idr -> subtotal_idr
  product_name_snapshot, product_image_snapshot, unit_snapshot,
  cost_price_idr_snapshot, variant_id, variant_name_snapshot -> SEMUA ADA

Select item:
  id,order_id,product_id,qty,product_name_snapshot,product_image_snapshot,
  unit_snapshot,variant_id,variant_name_snapshot,price_idr_snapshot,
  subtotal_idr
(Tambahkan cost_price_idr_snapshot hanya di tampilan admin.)

Embed dari orders (sudah ada FK order_items.order_id -> orders.id):
  .select('id,order_number,status,total_cod_idr,
           order_items(id,product_id,qty,product_name_snapshot,
           product_image_snapshot,variant_name_snapshot,
           price_idr_snapshot,subtotal_idr)')

=====================================================================
5. order_status_history
=====================================================================
Kolom: id, order_id, old_status, new_status, actor_id (uuid),
actor_email, actor_role, note, created_at.
Semua yang Anda sebut ADA, ditambah actor_id.
FK order_status_history.order_id -> orders.id SUDAH ADA, jadi bisa di-embed:
  orders.select('id,status,order_status_history(id,old_status,new_status,
                 actor_role,note,created_at)')
Catatan: baris riwayat dibuat otomatis oleh trigger trg_orders_status_history.
Jangan insert riwayat dari klien.

=====================================================================
6. reviews
=====================================================================
Kolom: id, order_id, product_id, buyer_id (wajib), rating (smallint),
comment, image_paths (text[]), photos (jsonb, LEGACY), user_id (sama dengan
buyer_id, disinkronkan trigger), reviewer_name, verified_purchase (bool),
created_at, updated_at.
Semua yang Anda sebut ADA.

Pakai image_paths untuk foto ulasan. Abaikan photos.
Filter ulasan milik pembeli: buyer_id.
Statistik avg_rating dan review_count di products diperbarui otomatis oleh
trigger trg_reviews_stats. Jangan dihitung atau ditulis dari klien.

Select ulasan:
  id,product_id,order_id,buyer_id,reviewer_name,rating,comment,image_paths,
  verified_purchase,created_at

Hanya pembeli dengan pesanan berstatus 'selesai' untuk produk itu yang
boleh menulis ulasan (policy RLS). Tangani error izin dengan pesan jelas.

=====================================================================
7. RPC create_order
=====================================================================
Signature ASLI:
  create_order(
    p_seller_id uuid DEFAULT null,
    p_items jsonb DEFAULT '[]',
    p_address jsonb DEFAULT '{}',
    p_notes text DEFAULT null,
    p_shipping_fee_idr bigint DEFAULT null,
    p_route_distance_km numeric DEFAULT null,
    p_shipping_status text DEFAULT null
  ) returns uuid (id pesanan baru)

p_route_distance_km dan p_shipping_status SUDAH ADA di signature.

Format setiap item di p_items:
  { "product_id": "<uuid>", "variant_id": "<id varian atau kosong>",
    "quantity": 2 }
- Jumlah dibaca dari "quantity" atau "qty" (keduanya diterima).
- variant_id opsional. Jika dikirim, varian dicari di products.variants
  berdasarkan field "id" varian.
- variant_name opsional (hanya cadangan nama).
- JANGAN kirim harga. Harga selalu diambil server dari products dan varian.

Format p_address (jsonb), key yang dibaca server:
  recipient_name, recipient_phone (atau phone), province, city, regency,
  district, village, postal_code, address_detail, street_address,
  house_number, landmark, latitude, longitude

Perilaku penting:
- Pembeli tidak boleh membeli produk miliknya sendiri.
- Semua item harus dari penjual yang sama dengan p_seller_id.
- Stok dikurangi di server, error 'Stok ... tidak cukup' jika kurang.
- Error dikembalikan sebagai exception. Tampilkan pesannya ke pembeli.

ONGKIR (PENTING):
Versi RPC saat ini masih membaca p_shipping_fee_idr dari klien.
JANGAN mengirim p_shipping_fee_idr dari klien. Saya sedang memperbaiki RPC
supaya ongkir dihitung di server dari store_settings
(base_shipping_fee_idr + per_km_fee_idr x jarak).
Kirim hanya p_route_distance_km (jarak rute, informasi) dan
p_shipping_status. Tampilkan estimasi ongkir di UI memakai rumus yang sama,
tetapi nilai final yang berlaku adalah hasil server. Setelah pesanan
dibuat, baca shipping_fee_idr dan total_cod_idr dari tabel orders.

RPC cancel_order(p_order_id uuid, p_reason text DEFAULT null)
Pembatalan HANYA lewat RPC ini.

=====================================================================
8. TABEL LAIN (untuk referensi select)
=====================================================================
addresses:
  id, user_id, label, recipient_name, phone, province, regency, city,
  district, village, postal_code, street_address, address_detail,
  house_number, landmark, latitude, longitude, is_primary, created_at,
  updated_at
  Catatan: ada pasangan regency/city dan street_address/address_detail.
  Tulis KEDUANYA (isi sama) agar kompatibel dengan data lama.
  Filter: user_id = user.id.

=====================================================================
LANJUTKAN FITUR 2 SEKARANG.
Setelah selesai: daftar file yang diubah, npm run build, tsc --noEmit,
checklist uji manual, lalu tunggu persetujuan saya.
=====================================================================
