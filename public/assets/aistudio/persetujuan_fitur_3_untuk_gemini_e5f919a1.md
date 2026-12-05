FITUR 3 DISETUJUI. LANJUTKAN KE FITUR 4 (CHAT REALTIME).

Verifikasi saya di database rmstore:
- Login Google dan Email OTP keduanya sudah dipakai dan berhasil membuat akun.
- Profil dibuat trigger (1 admin, 1 buyer). Peran admin ditentukan database.
- Tidak ada kode yang menulis profiles.role dari frontend. Benar.

PERTANYAAN SEBELUM LANJUT (jawab singkat di awal laporan Fitur 4):
1. subscribeTransactionSync di OrdersPage.tsx: apa sebenarnya yang dilakukannya?
   Jika masih memakai polling, BroadcastChannel, atau setInterval, hapus.
   Pembeli tidak boleh polling. Muat pesanan saat halaman dibuka, saat tab
   kembali aktif (throttle 15 detik, sudah Anda kerjakan), dan setelah aksi
   pengguna. Pembeli tidak membuka WebSocket kecuali di layar chat.
2. Lihat ke bawah: file jawaban_fitur_3_dan_chat_untuk_gemini.md tidak
   ditemukan di workspace Anda. ISI FILE ITU DITEMPELKAN LANGSUNG DI BAWAH
   PESAN INI. Baca bagian A, B, dan C sebelum mengerjakan Fitur 4.

RINGKASAN ISI FILE YANG HILANG (WAJIB DIPATUHI):

A. create_order: ongkir dihitung SERVER (base_shipping_fee_idr + per_km_fee_idr
   x jarak, dibulatkan ke atas jika round_up_km). Parameter p_shipping_fee_idr
   diabaikan server. Kirim p_address.latitude dan p_address.longitude dan
   p_route_distance_km. Tampilkan ongkir dan total final dari kolom
   orders.shipping_fee_idr dan orders.total_cod_idr setelah pesanan dibuat.
   Rumus estimasi di UI harus sama dengan server.
   -> Periksa kode checkout: pastikan tidak ada yang mengirim p_shipping_fee_idr,
      dan latitude/longitude alamat ikut dikirim.

B. Tabel chat_threads, chat_messages, notifications SUDAH ADA di database
   (jangan jalankan DDL dari audit Anda).
   1. TIDAK ADA UPDATE langsung ke chat_threads dan chat_messages dari klien.
      Menandai dibaca: supabase.rpc('mark_thread_read', { p_thread_id }).
   2. TIDAK ADA INSERT notifikasi dari klien. Notifikasi dibuat trigger:
      pesanan baru -> admin; status pesanan berubah -> pembeli;
      pesan chat baru -> lawan bicara. Klien hanya SELECT notifikasi dan
      UPDATE kolom is_read dan read_at.
   3. Hak INSERT per kolom:
      - chat_threads: hanya buyer_id, seller_id, order_id, subject.
      - chat_messages: hanya thread_id, sender_id, sender_role, sender_name, body.
   4. Satu thread umum (order_id null) per pembeli, dan satu thread per pesanan.
      Jika insert gagal karena duplikat, ambil thread yang sudah ada.
   5. Isi pesan 1 sampai 2000 karakter.
   6. Realtime aktif untuk orders, chat_threads, chat_messages, notifications.

C. Aturan Realtime (skala ratusan ribu pembeli):
   - ADMIN: subscribe postgres_changes pada orders, chat_threads, notifications.
     Satu channel per tabel. Presence hanya admin.
   - PEMBELI: tidak membuka WebSocket di beranda, produk, keranjang.
     Buka satu channel HANYA saat layar chat terbuka
     (filter thread_id=eq.<id> untuk chat_messages), tutup saat keluar.
   - Notifikasi pembeli: query biasa (is_read=false, limit 20) saat aplikasi
     dibuka, saat tab kembali aktif, dan setelah aksi. Tanpa interval.
   - Badge belum dibaca: select('id', { count: 'exact', head: true }).

PEKERJAAN FITUR 4 (CHAT REALTIME):
1. Ganti src/lib/chatStore.ts (penyimpanan memori, Math.random, event lokal)
   dengan query Supabase ke chat_threads dan chat_messages.
2. Sambungkan ChatInboxPanel.tsx, AdminOrdersView.tsx, OrdersPage.tsx,
   AdminDashboardPage.tsx, App.tsx ke chat Supabase.
3. Pembeli: buka thread (umum atau per pesanan), kirim pesan, lihat balasan
   realtime hanya saat layar chat terbuka, tandai dibaca lewat RPC.
4. Admin: daftar thread terurut last_message_at desc dengan paginasi
   (20 per halaman), badge unread_for_admin, balas, tandai dibaca lewat RPC.
5. Pesan dimuat dengan paginasi (30 terbaru, muat lebih lama saat scroll ke atas).
6. Tutup channel Realtime saat logout atau saat layar chat ditutup.
7. Jangan memakai localStorage, BroadcastChannel, atau polling untuk chat.

Setelah selesai: daftar file yang diubah, npm run build, tsc --noEmit,
checklist uji manual, lalu tunggu persetujuan saya sebelum Fitur 5 (Presence).
