# Panduan Setup & Penggunaan Aplikasi Kasir Retail (PC + Android APK + Supabase + Midtrans + Telegram + Firebase + GitHub OTA)

Dokumen ini memandu Anda mengisi kredensial backend, mengaktifkan GitHub Pages sebagai URL aplikasi, membangun APK di Android Studio, serta mengatur auto-update dari GitHub tanpa menghapus data dan cache aplikasi.

---

## Struktur Proyek

- `web/` - Aplikasi Frontend React + Vite + Tailwind (responsif untuk PC Desktop & Android WebView, mode offline IndexedDB, Barcode Scanner, Multi-Satuan, Harga Grosir, Cetak Struk Thermal).
- `web/public/config/brand.json` - Konfigurasi nama toko, tagline, warna aksen, header/footer struk yang bisa langsung diedit di GitHub.
- `web/public/app-release.json` - Konfigurasi versi APK terbaru & trigger popup wajib update di GitHub.
- `supabase/` - Skema SQL database (`migrations/20261210000000_init_pos_schema.sql`), seed data (`seed.sql`), dan 4 Edge Functions (`midtrans-create-tx`, `midtrans-webhook`, `notify-event`, `telegram-bot`).
- `android/` - Project Android Studio (Kotlin + Gradle) dengan izin operasional POS lengkap (Kamera, Bluetooth, GPS, Penyimpanan, Notifikasi, Keep Screen On), Bridge Printer Bluetooth ESC/POS, Firebase FCM, Auto-Update HTTP cache tanpa hapus data lokal, dan Popup Wajib Update APK.
- `replica/` - Artefak perencanaan `replica-skill` (`recon.md`, `features.csv`, `architecture.md`, `schema.sql`, `design/tokens.json`, `brand.json`).

---

## Langkah 1: Upload ke GitHub & Aktifkan GitHub Pages (URL Aplikasi)

1. Repository GitHub Anda: `https://github.com/idhamkhalid24/modern_kasir` (URL Aplikasi Web: `https://idhamkhalid24.github.io/modern_kasir/`).
2. Buka **Repository Settings -> Pages -> Source**: pilih **GitHub Actions**.
4. (Opsional tapi disarankan) Di **Settings -> Secrets and variables -> Actions -> Variables**, tambahkan:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_MIDTRANS_CLIENT_KEY`
   - `VITE_MIDTRANS_IS_PRODUCTION` (`false` untuk Sandbox, `true` untuk Production)
5. Setiap kali Anda mengubah codingan atau mengedit file `web/public/config/brand.json` langsung dari website GitHub, workflow `.github/workflows/deploy-pages.yml` otomatis melakukan build dan menerbitkan aplikasi ke URL:
   `https://<USERNAME_GITHUB>.github.io/<NAMA_REPO>/`

---

## Langkah 2: Setup Database Supabase (Backend)

1. Buat project baru di [Supabase](https://supabase.com).
2. Buka **SQL Editor** di dashboard Supabase:
   - Salin dan jalankan seluruh isi `supabase/migrations/20261210000000_init_pos_schema.sql`.
   - Opsional: jalankan `supabase/seed.sql` untuk mengisi produk retail contoh (Air Mineral, Mie Instan, Beras, Minyak Goreng beserta multi-satuan & harga grosir).
3. Catat **Project URL** dan **anon public key** dari **Settings -> API**.

---

## Langkah 3: Isi Secrets & Deploy Supabase Edge Functions

Semua kunci rahasia (Midtrans Server Key, Token Bot Telegram, Firebase Service Account) disimpan aman di **Supabase Edge Function Secrets**, bukan di frontend atau APK.

Install Supabase CLI lalu jalankan dari root folder project:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF

# Isi semua secret sesuai kebutuhan Anda (lihat supabase/.env.example)
supabase secrets set \
  MIDTRANS_SERVER_KEY="SB-Mid-server-XXXX" \
  MIDTRANS_IS_PRODUCTION="false" \
  TELEGRAM_BOT_TOKEN="123456789:AAFxxxx" \
  TELEGRAM_ADMIN_CHAT_ID="-100123456789" \
  TELEGRAM_WEBHOOK_SECRET="rahasia_webhook_anda" \
  FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account","project_id":"..."}'

# Deploy ke-4 Edge Functions
supabase functions deploy midtrans-create-tx
supabase functions deploy midtrans-webhook --no-verify-jwt
supabase functions deploy notify-event
supabase functions deploy telegram-bot --no-verify-jwt
```

---

## Langkah 4: Hubungkan Webhook Midtrans & Bot Telegram

### A. Midtrans Notification URL
1. Buka **Midtrans Dashboard -> Settings -> Configuration -> Payment Notification URL**.
2. Isi dengan URL Edge Function `midtrans-webhook`:
   `https://<PROJECT_REF>.supabase.co/functions/v1/midtrans-webhook`
3. Setiap pembayaran QRIS/Snap yang lunas otomatis mengubah status nota menjadi `paid`, memotong stok gudang, mengirim notifikasi ke Telegram Owner, dan mengirim push notification Firebase ke HP kasir.

### B. Telegram Bot Webhook (Perintah & Approval Void)
1. Buat bot di Telegram lewat `@BotFather` lalu dapatkan `TELEGRAM_BOT_TOKEN`.
2. Daftarkan webhook bot ke Supabase Edge Function `telegram-bot` dengan membuka URL berikut di browser/curl (ganti token, secret, dan project ref):
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot","secret_token":"rahasia_webhook_anda"}'
   ```
3. Kirim `/start` ke bot Anda untuk melihat Chat ID Anda, lalu masukkan Chat ID tersebut ke `TELEGRAM_ADMIN_CHAT_ID` dan ke kolom **Telegram Chat ID** di menu Pengaturan aplikasi.
4. Perintah bot yang tersedia: `/omzet`, `/stok`, `/transaksi`, `/shift`, `/bantuan`. Saat kasir mengajukan Void/Refund, Owner cukup tap tombol **Setujui** atau **Tolak** langsung dari chat Telegram!

---

## Langkah 5: Setup Firebase Push Notification & Android Studio (APK)

1. File `google-services.json` dari Firebase sudah ditanam ke `android/app/google-services.json` untuk package name `com.modernkasir.aji`.
2. Untuk server pengirim FCM: di Firebase Console -> **Project Settings -> Service Accounts -> Generate New Private Key**, unduh JSON lalu simpan ke secret `FIREBASE_SERVICE_ACCOUNT_JSON` di Supabase.
3. URL GitHub Pages aplikasi sudah diset di `android/gradle.properties`:
   ```properties
   GITHUB_APP_URL=https://idhamkhalid24.github.io/modern_kasir/
   GITHUB_VERSION_URL=https://idhamkhalid24.github.io/modern_kasir/version.json
   ```
4. Buka folder `android/` di **Android Studio**, tunggu Gradle sync selesai, lalu jalankan **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.

---

## Langkah 6: Cara Kerja Auto-Update GitHub Tanpa Hapus Cache & Popup Wajib Update APK

### 1. Update Tampilan / Codingan / Aset di GitHub (Otomatis tanpa hapus data lokal)
- Edit codingan di `web/` atau ubah nama/logo/struk di `web/public/config/brand.json` langsung melalui GitHub lalu commit ke `main`.
- GitHub Actions otomatis men-deploy versi web baru dan membuat `version.json` dengan hash `webVersion` baru.
- Saat aplikasi Android dibuka atau di-resume:
  - `UpdateManager.kt` mengecek `version.json` (bypass HTTP cache).
  - Jika `webVersion` berubah, aplikasi hanya memanggil `webView.clearCache(true)` (membersihkan cache file HTML/JS/CSS saja) dan memuat ulang URL dengan parameter versi baru.
  - **Login Supabase, keranjang kasir, data offline IndexedDB, dan pengaturan printer TIDAK ikut terhapus**, sehingga kasir tidak perlu hapus data/cache dari pengaturan Android!

### 2. Popup Wajib Update APK dari GitHub Releases
1. Naikkan `versionCode` dan `versionName` di `android/app/build.gradle.kts` (misal ke `versionCode = 2`, `versionName = "1.1.0"`), lalu build APK baru dan upload ke **GitHub Releases** repository Anda.
2. Edit file `web/public/app-release.json` langsung di GitHub:
   ```json
   {
     "latestAndroidVersionCode": 2,
     "minAndroidVersionCode": 2,
     "latestAndroidVersionName": "1.1.0",
     "forceUpdate": true,
     "apkDownloadUrl": "https://github.com/USERNAME_ANDA/NAMA_REPO/releases/latest/download/app-release.apk",
     "changelog": "Perbaikan printer Bluetooth dan peningkatan performa kasir"
   }
   ```
3. Pengguna APK versi lama akan langsung melihat **popup wajib update** (tidak bisa ditutup) dengan tombol unduh langsung dari link APK GitHub Anda.
