FITUR 2 DISETUJUI. LANJUTKAN KE FITUR 3 (AUTH & ROLE).

Hasil verifikasi saya terhadap database dan log produksi rmstore:
- Semua request REST dari aplikasi produksi dalam 3 jam terakhir berstatus 200
  (orders, categories, products, profiles, addresses, reviews, auth, storage,
  realtime). Tidak ada error 4xx/5xx.
- Foto produk dimuat normal dari bucket images.
- cancel_order memang mengembalikan stok produk dan stok varian. Sesuai laporan Anda.
- Polling setInterval sudah hilang.

SATU CATATAN PERFORMA (kerjakan bersamaan dengan Fitur 3, bukan terpisah):
Dalam 3 jam terakhir ada 113 request ke /rest/v1/orders dan 80 request ke
/rest/v1/categories, padahal products hanya 51. Itu terlalu banyak untuk
sedikit pengguna uji. Periksa:
1. Apakah ada useEffect yang memanggil listMyOrdersPage / adminListOrdersPage /
   getCategories lagi pada setiap render atau setiap perubahan state kecil
   (dependency array terlalu luas, atau fungsi yang tidak distabilkan).
2. Apakah cache TTL 60 detik untuk categories benar-benar dipakai oleh semua
   pemanggil (termasuk halaman beranda, kategori, dan admin).
3. Apakah dua komponen memanggil fetch yang sama saat mount bersamaan.
   Gabungkan atau bagikan hasilnya (deduplikasi request yang sedang berjalan).
4. Pesanan hanya dimuat saat halaman Pesanan atau dashboard admin dibuka,
   bukan di App.tsx pada setiap perubahan rute.

PERUBAHAN DATABASE SEJAK LAPORAN ANDA
Baca file jawaban_fitur_3_dan_chat_untuk_gemini.md (bagian A sampai D).
Intinya: ongkir dihitung server, notifikasi dibuat trigger, mark_thread_read
adalah RPC, profil dibuat trigger, peran admin ditentukan database.

KERJAKAN FITUR 3 SEKARANG. Setelah selesai:
1. Daftar file yang diubah.
2. npm run build dan tsc --noEmit.
3. Checklist uji manual.
4. Tunggu persetujuan saya sebelum Fitur 4 (Chat realtime).
