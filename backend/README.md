# Pasar Lokal — Marketplace Lokal COD (React + TypeScript PWA & Backend Go)

Aplikasi web marketplace lokal satu penjual (satu toko untuk satu kabupaten) dengan metode pembayaran **Cash on Delivery (COD)** dan perhitungan ongkos kirim berbasis **jarak rute jalan**, bukan jarak garis lurus.

> **Catatan Lingkungan AI Studio:** Lingkungan preview AI Studio hanya menjalankan runtime Node.js/Vite untuk frontend. Backend Go (`/backend`) tidak dapat dijalankan langsung di kontainer preview ini, sehingga di mode preview tanpa `VITE_API_BASE_URL`, antarmuka berjalan dengan **Mode Demo (label "Data demo")**. Untuk penggunaan nyata, jalankan backend Go secara lokal atau deploy ke VPS Hostinger lalu arahkan `VITE_API_BASE_URL` ke URL API Go tersebut.

---

## 1. Struktur Folder Proyek

```text
.
├── .env.example                 # Contoh environment variable frontend (tanpa secret)
├── index.html                   # Entry HTML + meta PWA
├── package.json                 # Dependensi frontend React + Vite + PWA + Leaflet
├── public/                      # Ikon PWA (icon.svg, pwa-192x192.png, pwa-512x512.png, apple-touch-icon.png)
├── src/
│   ├── config/storeConfig.ts    # Konfigurasi tampilan default (nama, logo teks, warna utama, WA)
│   ├── lib/                     # Supabase Auth client, REST API client, formatter Rupiah, demo store
│   ├── hooks/                   # Hook instalasi PWA & status koneksi offline
│   ├── components/              # Peta pin Leaflet, navbar mobile/desktop, PWA install prompt
│   └── pages/                   # Beranda, Kategori, Detail Produk, Keranjang, Checkout, Pesanan, Akun, Admin
└── backend/
    ├── .env.example             # Contoh environment variable backend Go (tanpa secret)
    ├── Dockerfile               # Build image Docker multi-stage untuk backend Go
    ├── go.mod                   # Modul Go & dependensi (chi, pgx/v5, golang-jwt, rate)
    ├── openapi.yaml             # Kontrak OpenAPI 3.0 seluruh endpoint REST API
    ├── migrations/
    │   └── 001_init.sql         # Schema PostgreSQL Supabase, constraint, index, dan RLS
    ├── cmd/api/main.go          # Entrypoint HTTP server Go, CORS, rate limit, graceful shutdown
    └── internal/
        ├── config/              # Pembaca environment variable server
        ├── models/              # Model domain, validasi koordinat & alamat, konstanta status COD
        ├── routing/             # Adapter RouteDistanceProvider (OSRM, OpenRouteService, Google Routes)
        ├── middleware/          # Verifikasi JWT Supabase (JWKS + HS256), cek ADMIN_EMAIL, safe logger
        ├── repository/          # Query PostgreSQL parameterized & transaksi stok atomik FOR UPDATE
        └── handlers/            # Handler REST API & api_test.go (13 skenario pengujian wajib)
```

---

## 2. Cara Membuat Project Supabase & Mengaktifkan Login Google

1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard) dan klik **New Project**.
2. Pilih region terdekat (misalnya **Singapore / ap-southeast-1**), buat password database yang kuat, lalu tunggu project aktif.
3. Ambil kredensial berikut dari **Project Settings → API** dan **Database**:
   - **Project URL** (`VITE_SUPABASE_URL` & `SUPABASE_URL`)
   - **Anon / Public Key** (`VITE_SUPABASE_ANON_KEY`)
   - **JWT Secret** (`SUPABASE_JWT_SECRET`, opsional bila memakai JWKS otomatis)
   - **Database Connection String (Session/Transaction Pooler)** (`DATABASE_URL`)
4. **Aktifkan Google Sign-In di Supabase Auth**:
   - Buka [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Credentials → Create OAuth Client ID (Web application)**.
   - Tambahkan **Authorized redirect URI** dari halaman Supabase Auth Providers:
     `https://<PROJECT_REF>.supabase.co/auth/v1/callback`
   - Salin **Client ID** dan **Client Secret** ke **Supabase Dashboard → Authentication → Providers → Google**, lalu aktifkan toggle **Enable Sign in with Google**.
   - Di **Authentication → URL Configuration**, tambahkan URL frontend lokal (`http://localhost:3000`) dan domain produksi (`https://tokoanda.com`) ke **Redirect URLs**.

---

## 3. Cara Menjalankan Migration SQL

1. Buka **Supabase Dashboard → SQL Editor**.
2. Salin seluruh isi file `backend/migrations/001_init.sql` dan jalankan (**Run**).
3. Verifikasi seluruh 8 tabel (`profiles`, `addresses`, `categories`, `products`, `store_settings`, `orders`, `order_items`, `order_status_history`) terbentuk beserta index dan Row Level Security (RLS).

*(Alternatif CLI)*:
```bash
psql "$DATABASE_URL" -f backend/migrations/001_init.sql
```

---

## 4. Cara Mengisi Environment Variables & Menjalankan Lokal

### Backend Go (`/backend`)
1. Salin `backend/.env.example` menjadi `backend/.env` dan isi nilai asli (jangan commit `.env`):
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Pastikan `ADMIN_EMAIL` diisi dengan alamat email Google pemilik toko tunggal.
3. Jalankan backend Go (butuh Go 1.23+ terpasang di mesin lokal):
   ```bash
   cd backend
   go mod tidy
   go test ./...
   go run ./cmd/api
   ```
4. Verifikasi health check:
   ```bash
   curl http://localhost:8080/health
   # Output: {"status":"ok"}
   ```

### Frontend React + Vite (`/`)
1. Salin `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
2. Isi:
   - `VITE_API_BASE_URL=http://localhost:8080`
   - `VITE_SUPABASE_URL=https://<PROJECT_REF>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<SUPABASE_ANON_KEY>`
3. Jalankan frontend:
   ```bash
   npm install
   npm run dev
   ```

---

## 5. Cara Menguji Alur COD & Pengujian Otomatis

1. Jalankan suite unit test backend Go (mencakup 13 skenario keamanan, stok konkuren, radius, otorisasi admin, dan fallback ongkir):
   ```bash
   cd backend
   go test -v ./...
   ```
2. Pengujian manual end-to-end COD:
   - Masuk di frontend dengan akun Google **pembeli** (bukan `ADMIN_EMAIL`), tambahkan produk ke keranjang, pilih pin peta & isi alamat lengkap, lalu centang persetujuan COD → pastikan pesanan tercipta berstatus `menunggu_konfirmasi` dan stok berkurang.
   - Uji masuk sebagai akun `ADMIN_EMAIL`, buka menu **Admin**, tetapkan koordinat toko & ongkir (atau konfirmasi ongkir sementara), ubah status bertahap: `dikonfirmasi` → `disiapkan` → `dalam_pengantaran` → `selesai`.
   - Uji pembeli mencoba membatalkan pesanan setelah status `disiapkan` → sistem harus menolak pembatalan dengan alasan yang jelas.

---

## 6. Cara Deploy Backend Go ke VPS Hostinger + Domain & HTTPS

1. **Siapkan VPS Ubuntu di Hostinger**:
   - Login SSH ke VPS: `ssh root@IP_VPS_ANDA`
   - Pasang Docker & Docker Compose atau Go + Caddy/Nginx.
2. **Opsi Docker (disarankan)**:
   ```bash
   cd /opt/pasar-lokal/backend
   cp .env.example .env
   nano .env # Isi DATABASE_URL, SUPABASE_URL, ADMIN_EMAIL, CORS_ALLOWED_ORIGINS, ROUTING_*
   docker build -t pasar-lokal-api .
   docker run -d --name pasar-lokal-api --restart unless-stopped \
     --env-file .env -p 127.0.0.1:8080:8080 pasar-lokal-api
   ```
3. **Konfigurasi Domain & HTTPS (Contoh Caddy Reverse Proxy — Otomatis TLS Let's Encrypt)**:
   Arahkan A-Record subdomain `api.domainanda.com` ke IP VPS Hostinger, lalu pasang Caddy (`/etc/caddy/Caddyfile`):
   ```caddyfile
   api.domainanda.com {
       reverse_proxy 127.0.0.1:8080
       header {
           Strict-Transport-Security "max-age=31536000; includeSubDomains"
           X-Content-Type-Options "nosniff"
       }
   }
   ```
   *(Alternatif Nginx + Certbot)*:
   ```nginx
   server {
       server_name api.domainanda.com;
       location / {
           proxy_pass http://127.0.0.1:8080;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```
   Lalu jalankan `sudo certbot --nginx -d api.domainanda.com`.
4. **Menghubungkan Frontend ke URL API**:
   - Build frontend dengan `VITE_API_BASE_URL=https://api.domainanda.com`, `VITE_SUPABASE_URL`, dan `VITE_SUPABASE_ANON_KEY`, lalu host folder `dist/` di Vercel, Cloudflare Pages, atau Nginx di VPS yang sama.
   - Pastikan `CORS_ALLOWED_ORIGINS` di `.env` backend Go berisi URL frontend HTTPS Anda (mis. `https://tokoanda.com`).

---

## 7. Backup Database & Memeriksa Log

- **Memeriksa Log Backend Go**:
  - Jika memakai Docker: `docker logs -f --tail 200 pasar-lokal-api`
  - Jika memakai systemd: `journalctl -u pasar-lokal-api -f`
  - Log diformat JSON terstruktur tanpa token, password, maupun alamat lengkap pembeli.
- **Backup Database Supabase**:
  - Gunakan backup harian otomatis dari dashboard Supabase (paket Pro) atau jadwalkan `pg_dump` terenkripsi via cron di server aman:
    ```bash
    pg_dump "$DATABASE_URL" -Fc -f "/backup/pasar_lokal_$(date +%F).dump"
    ```

---

## 8. Daftar Pekerjaan Konfigurasi Manual Sebelum Go-Live

1. Mengisi kredensial Supabase (`DATABASE_URL`, `SUPABASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`).
2. Mengaktifkan Google OAuth Client ID & Secret pada Supabase Auth.
3. Menentukan `ADMIN_EMAIL` di `backend/.env`.
4. Mengisi koordinat lokasi toko, alamat toko, nomor WhatsApp resmi, radius layanan (km), dan tarif ongkir melalui halaman **Admin → Pengaturan Toko**.
5. Mengonfigurasi penyedia perhitungan jarak rute jalan (`ROUTING_PROVIDER=osrm` / `openrouteservice` / `google_routes`, beserta `ROUTING_BASE_URL` dan `ROUTING_API_KEY` khusus server).
6. Mengisi data kategori dan produk asli melalui dashboard Admin (mengganti data demo).
7. Menghubungkan domain, HTTPS/TLS, dan `CORS_ALLOWED_ORIGINS`, lalu menjalankan seluruh pengujian transaksi & keamanan end-to-end sebelum dibuka ke publik.
