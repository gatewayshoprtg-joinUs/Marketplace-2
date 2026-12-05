FITUR 4 DISETUJUI (kode). LANJUTKAN KE FITUR 5 (LIVE PRESENCE).

Verifikasi saya: log produksi 3 jam terakhir tidak mencatat error, tetapi juga
BELUM ada request ke chat_threads, chat_messages, notifications, atau RPC.
Artinya build Fitur 4 belum diuji dari aplikasi online. Saya akan memeriksa
ulang log setelah pengguna menguji chat dan checkout.

TEMUAN YANG PERLU DIPERHATIKAN SEBELUM MENGERJAKAN FITUR 5:
1. Jangan menambah Realtime untuk pembeli di luar layar chat.
2. Jangan mengubah kontrak chat yang sudah disetujui.

FITUR 5: LIVE PRESENCE (ATURAN SKALA RATUSAN RIBU PEMBELI)
Melacak setiap pembeli lewat Supabase Presence TIDAK BOLEH. Itu membuat
ratusan ribu koneksi WebSocket terbuka dan akan melewati batas Realtime.

Langkah:
1. Audit dulu. Tampilkan semua tempat "live indicator" dipakai di UI:
   file, komponen, dan apa yang ditampilkan (misalnya jumlah pembeli online,
   status penjual online, titik hijau). Tunggu persetujuan saya sebelum mengubah.
2. Usulan desain (ikuti kecuali ada alasan kuat):
   a. Presence HANYA untuk admin. Satu channel, misalnya 'admin-presence',
      hanya diikuti oleh akun yang is_admin() = true. Dipakai untuk menampilkan
      "admin lain sedang online" di dashboard admin.
   b. "Pembeli online" TIDAK dihitung dari WebSocket. Ganti dengan angka dari
      database yang diambil saat dashboard dibuka atau di-refresh manual:
      jumlah pesanan hari ini, pesan belum dibaca, pesanan menunggu konfirmasi.
      Jangan polling interval.
   c. Indikator "Toko buka/tutup" untuk pembeli dihitung di klien dari
      store_settings (operating_days, operating_open_time,
      operating_close_time) dan jam perangkat. Tanpa koneksi tambahan.
   d. Hapus livePresence.ts yang memakai fetch('/api/presence'), WebSocket('/ws'),
      sendBeacon. Putuskan importnya (jangan hapus file referensi).
   e. useReportBuyerPresence tetap tidak aktif. Hapus hook ini dari pemakai
      jika tidak lagi diperlukan.
3. Tutup channel presence saat logout dan saat admin meninggalkan dashboard.
4. Tidak ada localStorage, BroadcastChannel, atau polling.

Setelah selesai: daftar file yang diubah, npm run build, tsc --noEmit,
checklist uji manual, lalu tunggu persetujuan saya sebelum Fitur 6
(Notifikasi).

PRATINJAU FITUR 6 (NOTIFIKASI), jangan dikerjakan dulu:
- Notifikasi dibuat otomatis oleh trigger database. Klien hanya membaca dan
  menandai dibaca.
- Admin: subscribe postgres_changes pada notifications (sudah ada channel
  di AdminDashboardPage). Tampilkan lonceng, daftar, dan tandai dibaca.
- Pembeli: ambil notifications is_read=false limit 20 saat aplikasi dibuka,
  saat tab aktif, dan setelah aksi. Tanpa WebSocket.
- Web Notification API (pop-up OS dan suara) hanya saat aplikasi terbuka.
