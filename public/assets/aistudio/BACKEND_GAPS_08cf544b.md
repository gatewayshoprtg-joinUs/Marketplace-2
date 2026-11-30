# Celah Frontend ↔ Backend (perlu ditambahkan di backend Go)

Backend memakai `DisallowUnknownFields`, jadi field di luar model ditolak (HTTP 400).
Sebagai pengaman, `src/lib/apiClient.ts` membuang field di bawah ini sebelum dikirim
(mode produksi saja). Akibatnya fitur terkait **tidak tersimpan di server**:

| Fitur | Field | Status sekarang |
|---|---|---|
| Harga modal & laba dashboard | `products.cost_price_idr`, `order_items.cost_price_idr_snapshot`, `completed_profit_idr` | Tidak tersimpan; laba tidak muncul |
| Teks estimasi tiba | `products.estimated_delivery_text` | Tidak tersimpan |
| Logo toko (URL) | `logo_url` pada pengaturan toko | Hanya diingat di perangkat admin |
| Hari & jam operasional | `operating_days`, `operating_open_time`, `operating_close_time` | Hanya diingat di perangkat admin |
| Foto ulasan | `photos` pada ulasan | Dibuang |
| Login admin "Kode Unik" | `POST /api/admin/login-code` | Tidak ada; admin produksi masuk lewat Google (`ADMIN_EMAIL`) |

Langkah menutup celah: tambah kolom di migrasi baru → tambah field di `models.go` →
sesuaikan query di `repository/postgres.go` → hapus entri terkait dari
`PRODUCT_PAYLOAD_KEYS` / `STORE_PAYLOAD_KEYS` / `LOCAL_ONLY_STORE_KEYS` di `apiClient.ts`.
