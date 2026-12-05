HASIL AUDIT DITERIMA. BERIKUT JAWABAN, KOREKSI, DAN ATURAN UNTUK LANGKAH 2.
Semua data di bawah sudah diverifikasi langsung dari database Supabase (project rmstore).

=====================================================================
A. JAWABAN 4 PERTANYAAN KLARIFIKASI
=====================================================================

1. seller_id
   - products.seller_id merujuk ke profiles.id (FK products_seller_id_fkey).
   - sellers.id juga merujuk ke profiles.id (FK sellers_id_fkey).
   - Artinya seller_id = user.id. Tidak ada pemetaan terpisah.
   - Saat admin menambah produk: seller_id = auth user id admin tersebut.
     (Policy "produk: admin tambah" mewajibkan is_admin() DAN seller_id = auth.uid().)
   - JANGAN menambah peran 'seller' sekarang. Admin = pemilik toko.
     Tabel sellers baru berisi 1 baris. Peran seller hanya jika nanti ada
     multi-penjual, dan itu butuh policy baru dari saya.
   - Filter .eq('seller_id', user.id) di apiClient.ts:1198 boleh dipertahankan.

2. Kolom store_settings (id = 1) dan shopping_venues
   Gunakan daftar kolom ASLI database ini. Sesuaikan field di
   src/types/marketplace.ts ke database, BUKAN sebaliknya.

   store_settings:
     id (smallint, selalu 1), store_name, logo_text, logo_url, primary_color,
     whatsapp_number, store_address, regency_name,
     operating_days (jsonb array string), operating_open_time (text),
     operating_close_time (text), product_grid_columns_mobile (int),
     product_grid_columns_desktop (int), latitude, longitude,
     service_radius_km (numeric), base_shipping_fee_idr (bigint),
     per_km_fee_idr (bigint), round_up_km (boolean),
     provisional_shipping_fee_idr (bigint), updated_at

   shopping_venues:
     id (uuid), slug, name, subtitle, icon_name, sort_order (int),
     is_active (boolean), created_at, updated_at
     (Sudah berisi 6 venue di database. Baca dari tabel, jangan seed ulang.)

   Jika ada field di marketplace.ts yang tidak ada di daftar ini, JANGAN
   asumsi. Laporkan ke saya dan saya yang membuat kolomnya.

3. Promo Banner (PromoBannerCarousel.tsx)
   Biarkan DEFAULT_BANNER_SLIDES sebagai UI statis. Itu bukan data demo.

4. Live Presence
   Benar. Hanya admin yang memakai Supabase Realtime Presence.
   Pembeli TIDAK melacak presence dan TIDAK membuka channel presence.

=====================================================================
B. KOREKSI PENTING
=====================================================================

1. DDL chat_threads, chat_messages, notifications pada Bagian 7 audit
   JANGAN dijalankan dan JANGAN dianggap final. Ada celah keamanan:
   - Semua policy memakai auth.uid() mentah (lambat di skala besar).
     Wajib (select auth.uid()) dan (select public.is_admin()).
   - notifications: INSERT terbuka untuk semua user login ke user_id mana pun
     (bisa dipalsukan/spam). Notifikasi harus dibuat oleh TRIGGER database,
     bukan oleh klien. Klien hanya SELECT dan menandai dibaca.
   - chat_messages: UPDATE terbuka untuk semua kolom (pembeli bisa mengedit isi
     pesan orang lain). Hanya is_read dan read_at yang boleh diubah.
   - chat_threads: pembeli bisa mengubah penghitung unread dan order_id.
   - Thread umum per pembeli bisa duplikat (UNIQUE order_id mengizinkan banyak NULL).
   - Indeks FK belum ada.
   Saya (bukan Gemini) akan menjalankan versi DDL yang sudah diperbaiki.
   Nama tabel dan kolom TETAP SAMA seperti usulan Anda, jadi kode klien tidak
   perlu berubah. Tunggu konfirmasi dari saya sebelum mengerjakan Fitur 4 (chat)
   dan Fitur 6 (notifikasi).

2. create_order: JANGAN kirim ongkir dari klien
   Koreksi untuk temuan 6.[4]. Ongkir akan dihitung di server dari
   store_settings (base_shipping_fee_idr + per_km_fee_idr x jarak).
   Panggil RPC hanya dengan:
     create_order({ p_seller_id, p_items, p_address, p_notes })
   Jangan kirim p_shipping_fee_idr. Parameter p_route_distance_km dan
   p_shipping_status boleh dikirim hanya sebagai informasi jarak/status,
   bukan sebagai penentu harga.
   Harga dan stok sudah dihitung di server oleh RPC. Jangan kirim harga dari klien.

3. cancel_order
   Panggil dengan { p_order_id, p_reason }. Sesuai temuan 6.[4].

4. Foto
   Fitur 1 sudah selesai dan diverifikasi bekerja. JANGAN ubah
   imageUploadService.ts dan storeConfig.ts.

=====================================================================
C. ATURAN WAJIB UNTUK FITUR 2 (PRODUK, ORDER, PROFIL, ALAMAT, KATEGORI,
   VENUE, PENGATURAN TOKO)
=====================================================================

1. Hapus semua import mockStore dan cabang fallback !isSupabaseConfigured.
2. Hapus fallback placeholder di src/lib/supabase.ts. Jika env kosong,
   tampilkan layar error konfigurasi yang jelas, tanpa data demo.
3. Ganti inMemoryStoreSettings dan inMemoryVenues dengan baca/tulis tabel
   store_settings (id = 1) dan shopping_venues. Cache memori TTL singkat
   (misalnya 60 detik) boleh untuk bacaan publik.
4. Produk: kirim products.variants sebagai array objek (jsonb), bukan string.
   Lengkapi field: variants, variant_group_name, variant_note, unit, slug,
   is_featured, cost_price_idr, estimated_delivery_text, venue_slug.
   ID varian: crypto.randomUUID().
5. Skema aktif: products.price dan products.image_paths (array path relatif).
   products juga punya price_idr dan image_url, tapi ada trigger
   sync_product_fields yang menyinkronkannya. Tulis hanya price dan image_paths.
6. Pesanan hanya lewat RPC create_order dan cancel_order.
   Jangan insert/update langsung ke orders atau order_items.
7. Status pesanan: baru, dikonfirmasi, diantar, selesai, dibatalkan.

PERFORMA (skala ratusan ribu pembeli):
8. Hapus polling setInterval 12 detik di App.tsx:388 untuk pembeli.
   Pembeli memuat pesanan saat halaman dibuka, saat ada aksi, dan saat
   tab kembali aktif (visibilitychange). Tanpa polling dan tanpa WebSocket.
9. Hapus polling setInterval 12 detik di AdminDashboardPage.tsx:285.
   Admin memakai Supabase Realtime (postgres_changes) setelah tabelnya
   dipublikasikan oleh saya. Sampai itu siap, muat data saat dibuka dan
   saat ada aksi (tanpa interval).
10. Ganti semua select('*') dan order_items(*) di apiClient.ts (baris 436, 467,
    818, 843, 904, 971, 1068, 1072, 1124, 1164, 1197, 1241, 1286, 1325, 1352,
    1357, 1394, 1401) dengan kolom spesifik.
11. Daftar produk dan pesanan memakai paginasi .range() maksimal 20-30 baris
    per halaman (infinite scroll atau tombol "muat lebih banyak").
12. Fetch yang saling lepas dijalankan paralel (Promise.all).
13. ProductCard.tsx baris 125-133: 4-6 gambar pertama memakai loading="eager"
    dan fetchPriority="high". Sisanya lazy. Hapus pola
    imgLoaded ? 'opacity-100' : 'opacity-0'. Pakai wadah ukuran tetap
    (aspect-ratio) dengan skeleton/warna latar sebagai placeholder.

KEAMANAN:
14. RLS di database yang menentukan hak akses, bukan pengecekan di frontend.
15. Jangan simpan token, data pribadi, atau keranjang di localStorage.
    Keranjang tetap di state memori sesi.

=====================================================================
D. ATURAN UMUM
=====================================================================
- Jangan hapus mockStore.ts, server.ts, backend/. Putus import-nya saja.
- Jangan ubah file statis: indonesiaRegions.ts, format.ts, gridLayout.ts,
  variants.ts, venues.ts, CSS, komponen UI murni.
- Penggantian nama sampleImg menjadi firstProductImg boleh dilakukan.
  Kata "preview" pada fitur UI yang sah (ProductCard, AdminSettingsView,
  previewUrl foto ulasan, onPreviewStorefront, ChatOrderItemPreview)
  TIDAK perlu diganti. Itu bukan kode demo.
- Jika ragu atau butuh kolom/tabel baru, tanyakan dulu. Jangan asumsi.

=====================================================================
E. ALUR KERJA
=====================================================================
Kerjakan Fitur 2 sekarang. Setelah selesai:
1. Tampilkan daftar file yang diubah.
2. Jalankan build dan tsc --noEmit.
3. Berikan checklist uji manual.
4. Tunggu persetujuan saya sebelum lanjut ke Fitur 3 (Auth).
