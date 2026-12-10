# Architecture: TokoPOS (Hybrid Web + Android Studio POS)

## Stack

| layer | choice | why |
| --- | --- | --- |
| web & UI | React 18 + Vite + TypeScript + Tailwind CSS | Satu codebase responsif untuk PC Desktop & Android WebView, build statis ringan untuk GitHub Pages |
| offline store | IndexedDB (native wrapper) + localStorage | Transaksi kasir tetap berjalan cepat saat koneksi putus dan tersinkron otomatis tanpa bentrok dengan HTTP cache reset |
| android shell | Android Studio Kotlin + WebView + Native Bridge | Membungkus web URL GitHub ke APK dengan izin kamera, Bluetooth printer ESC/POS, GPS, FCM, OTA cache reset, & Force Update APK |
| database & auth | Supabase (PostgreSQL + RLS + Auth + Realtime + Storage) | Terkelola penuh, multi-outlet RLS aman, dan Realtime untuk status Midtrans & approval Void Telegram |
| secrets & bot | Supabase Edge Functions (Deno TypeScript) | Menyimpan rahasia server (Midtrans Server Key, Telegram Bot Token, Firebase Service Account) dan menjalankan Bot Telegram |
| payments | Midtrans (Snap & QRIS Core API via Edge Function) | Payment gateway Indonesia resmi tanpa membocorkan Server Key di klien |
| notifications | Firebase Cloud Messaging (FCM HTTP v1) + Telegram Bot | Push notification real-time ke perangkat Android/kasir dan laporan/approval ke Telegram Owner |
| hosting & OTA | GitHub Repository + GitHub Pages + GitHub Releases | Source code, konfigurasi brand/aset, deploy web otomatis, & file APK update terpusat di GitHub |

## Schema

Tables: 20. Access rules: Postgres Row Level Security (RLS) berbasis keanggotaan `outlet_id` / `owner_id` + RPC atomik `SECURITY DEFINER` untuk checkout, stok opname, dan void.
Lihat file migrasi lengkap di `supabase/migrations/20261210000000_init_pos_schema.sql` dan salinannya di `replica/schema.sql`.

## API & Edge Functions

| method path | does | who | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| RPC `process_pos_checkout` | Buat transaksi, item, pembayaran, potong stok dasar atomik | authenticated staff | `outlet_id, shift_id, items[], payment, client_tx_id` | `{ transaction_id, invoice_no, low_stock_products[] }` | F01 |
| POST `/functions/v1/midtrans-create-tx` | Buat Snap Token / QRIS Midtrans pakai `MIDTRANS_SERVER_KEY` | authenticated staff | `{ transaction_id, invoice_no, amount_idr, payment_type, customer }` | `{ order_id, snap_token, redirect_url, qris_url }` | F01 |
| POST `/functions/v1/midtrans-webhook` | Verifikasi SHA-512 signature, update status `paid`, trigger Telegram & FCM | Midtrans server | Payload notifikasi webhook Midtrans | `{ ok: true }` | F01 |
| POST `/functions/v1/notify-event` | Kirim notifikasi shift tutup, alert stok menipis, atau permintaan void inline button ke Telegram + FCM | authenticated staff | `{ event_type, outlet_id, payload }` | `{ telegram_sent, fcm_sent }` | F02, F03, F04 |
| POST `/functions/v1/telegram-bot` | Terima webhook command `/omzet`, `/stok`, `/transaksi`, `/shift` dan callback `approve_void` / `reject_void` | Telegram Bot API | Update JSON Telegram (`message` / `callback_query`) | `{ ok: true }` | F02, F04 |

## The parts that bite

- time zones: Semua timestamp database memakai `timestamptz` UTC, dikonversi ke `Asia/Jakarta` (WIB) saat format struk & rekap Bot Telegram.
- idempotency: Setiap transaksi kasir memiliki `client_tx_id` (UUID) unik agar antrian offline IndexedDB tidak pernah membuat nota ganda saat sinkron ulang; webhook Midtrans memeriksa status payment sebelum memproses ulang.
- races: Pengurangan stok dihitung di dalam transaksi Postgres (`UPDATE products SET stock_qty = stock_qty - ...`) memakai RPC atomik agar dua kasir bersamaan tetap akurat.
- update tanpa hapus cache/data: `UpdateManager` Android hanya memanggil `webView.clearCache(true)` (HTTP disk cache) saat `version.json` di GitHub berubah, tanpa menyentuh `WebStorage` (IndexedDB/localStorage) maupun `CookieManager` sehingga sesi login & data offline aman.

## Build order

1. Vertical slice: S01 Login/Demo + Shift -> S02 Kasir Barcode/Multi-Satuan/Harga Grosir -> Pembayaran Tunai/Midtrans -> Struk & Offline Queue.
2. Must-haves: S03 Riwayat & Void Telegram, S04 Produk/Multi-Satuan/Grosir/Stok Opname/PO, S05 Shift/Kas Kecil, S06 Laporan, S09 Settings & Update Center.
3. Should-haves: S07 Karyawan/Role/Absensi Foto+GPS, S08 CRM/Member/Poin/Promo, Firebase FCM & Bluetooth ESC/POS Bridge.
4. Fixes from feedback research: UI kasir simpel anti-lag, mode offline-first tanpa terputus saat jam sibuk, printer Bluetooth reconnect cepat, dan transparansi status sinkronisasi.
