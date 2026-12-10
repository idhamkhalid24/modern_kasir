# Review Pain Points & Fix Plan (Grounded Research)

Note: Rangkuman disusun berdasarkan temuan pencarian publik atas keluhan pengguna aplikasi kasir POS di Indonesia (Google Play rating 1-3 bintang & ulasan produk) tanpa mengarang kutipan atau URL palsu.

## Top Pain Points Addressed

1. **Aplikasi lag / lambat / bergantung internet saat jam ramai**
   - Fix: Implementasi offline-first IndexedDB catalog cache + transaction queue sehingga scan barcode dan input keranjang merespons instan (<16ms) walau internet mati, lalu otomatis sinkron saat terhubung.
2. **Sinkronisasi stok & harga terlambat antar pusat dan kasir**
   - Fix: Supabase Realtime subscription + atomik RPC `process_pos_checkout` serta badge status sinkronisasi yang jelas di header kasir.
3. **Printer Bluetooth thermal sering putus / susah cetak**
   - Fix: Native Android `AndroidBridge` dengan daftar printer terpasang, auto-reconnect MAC tersimpan sebelum cetak ESC/POS, serta fallback print HTML 58mm/80mm di PC/Android.
4. **Antarmuka terlalu padat dan membingungkan kasir baru**
   - Fix: Tata letak fokus Retail POS yang bersih: input barcode permanen di atas, pilihan satuan & harga grosir langsung tampil jelas per item, dan navigasi responsif antara PC (sidebar) dan Android (bottom bar).
5. **Update aplikasi sering memaksa user hapus data/cache atau keluar akun**
   - Fix: Mekanisme pemisahan HTTP cache (`clearCache(true)`) dari `WebStorage` (IndexedDB/localStorage/Cookies) di `UpdateManager.kt`, plus dialog wajib update APK saat versi native berubah.

## Positioning Angle

Untuk pemilik toko retail dan minimarket yang lelah dengan kasir yang sering lag saat internet terganggu dan update aplikasi yang merepotkan, TokoPOS menghadirkan kasir barcode offline-first yang ringan untuk PC dan Android, terintegrasi langsung dengan Midtrans, notifikasi Firebase, Bot Telegram owner, serta auto-update mulus langsung dari GitHub.
