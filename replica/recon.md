# Recon map: Aplikasi Kasir Retail & Bisnis POS (Acuan: com.klopos / majoo, Android & Web PC)

Scope: Retail / Toko & Minimarket POS (Kasir Barcode/SKU, Multi-Satuan, Harga Grosir, Stok Gudang, Shift & Kas Kecil, Laporan Keuangan, Absensi Karyawan, CRM/Promo, Midtrans, Bot Telegram, Firebase Notifikasi, Auto-Update GitHub).
For: Usaha Retail / Minimarket / Toko (Multi-outlet siap pakai, kompatibel PC Desktop & Android APK).
Date: 2026-12-10

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Google Play listing (com.klopos) | https://play.google.com/store/apps/details?id=com.klopos | Identitas paket, cakupan POS, izin kamera, lokasi, bluetooth, penyimpanan, notifikasi |
| 2 | Fitur kasir online resmi | https://majoo.id/produk/kasir-online | Navigasi kasir retail, multipayment, offline/online sync, shift, petty cash, split bill, void/refund |
| 3 | Fitur inventori & stok | https://majoo.id/produk/inventori | Kontrol stok terpusat, multi-satuan, stok opname, multi-gudang, alert stok menipis |
| 4 | Fitur akuntansi & keuangan | https://majoo.id/produk/akuntansi | Laba rugi, arus kas, HPP, pencatatan kas masuk/keluar |
| 5 | Fitur karyawan & absensi | https://majoo.id/produk/karyawan | Absensi foto + GPS, hak akses role kasir/owner, komisi |
| 6 | Fitur CRM & loyalti | https://majoo.id/produk/crm | Database pelanggan, poin member, voucher & promo |
| 7 | Halaman harga paket | https://majoo.id/harga | Perbandingan fitur antar paket Starter, Advance, Prime |

## Core loop

Kasir memindai barcode atau memilih produk retail (dengan pilihan satuan Pcs/Pack/Dus dan harga grosir otomatis), menerima pembayaran tunai atau digital (Midtrans QRIS/Snap) beserta cetak struk thermal Bluetooth/PC, sementara stok gudang, kas shift, laporan laba rugi, notifikasi Firebase, dan laporan Bot Telegram terbarui secara otomatis baik saat online maupun offline.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Login, Pilih Outlet & Buka Shift | `/login` | Autentikasi staf/owner via Supabase Auth atau PIN cepat, pilih cabang, input modal awal shift | AuthForm, OutletSelector, PinPad, OpenShiftModal, DemoBanner | empty, loading, filled, error, offline |
| S02 | Terminal Kasir Retail POS | `/pos` | Transaksi penjualan cepat via barcode scanner USB/Kamera, pilih multi-satuan & harga grosir otomatis, simpan antrian, checkout | BarcodeInput, CameraScannerModal, CategoryPills, ProductGrid, CartDrawer, UnitSelector, TierBadge, PaymentModal, ReceiptPreview | empty, loading, filled, midtrans_pending, offline_queued, error |
| S03 | Riwayat Transaksi, Void & Refund | `/transactions` | Daftar nota penjualan, detail item, cetak ulang struk, pengajuan Void/Refund dengan approval Bot Telegram | TransactionTable, FilterBar, ReceiptModal, VoidRequestModal, StatusBadge | empty, loading, filled, pending_approval, error |
| S04 | Produk, Multi-Satuan, Harga Grosir & Gudang | `/inventory` | Kelola katalog SKU/barcode, konversi multi-satuan, harga grosir bertingkat, kartu stok, stock opname, pembelian supplier | ProductFormModal, UnitTable, WholesaleTierEditor, StockLedger, StockOpnamePanel, PurchaseOrderForm | empty, loading, filled, low_stock_alert, error |
| S05 | Shift Kasir & Kas Kecil (Petty Cash) | `/shifts` | Pantau shift aktif, catat kas masuk/keluar operasional, tutup shift dengan rekonsiliasi fisik & kirim ringkasan Telegram | ShiftSummaryCard, CashMovementForm, CloseShiftModal, ShiftHistoryTable | empty, open_shift, closed_shift, discrepancy_warning |
| S06 | Laporan Penjualan & Keuangan | `/reports` | Dashboard omzet, HPP, laba kotor, breakdown pembayaran, produk terlaris, export CSV | MetricCards, RevenueChart, PaymentBreakdown, TopProductsTable, ExportCsvButton | empty, loading, filled, date_filtered |
| S07 | Karyawan, Hak Akses & Absensi | `/employees` | Kelola staf, role (owner/manager/kasir/gudang), absensi masuk/pulang dengan kamera selfie + GPS | EmployeeList, RoleMatrix, AttendanceClockCard, CameraCapture, GpsBadge | empty, loading, permission_denied, clocked_in, error |
| S08 | CRM Pelanggan, Member & Promo | `/crm` | Database pelanggan, poin member otomatis, histori belanja, buat promo/diskon/voucher | CustomerTable, CustomerModal, PromoCardList, VoucherForm | empty, loading, filled, error |
| S09 | Pengaturan, Integrasi & Update GitHub | `/settings` | Pengaturan brand (editable di GitHub), printer thermal Bluetooth/PC, cek status Supabase/Midtrans/FCM/Telegram, cek update OTA & APK | BrandConfigCard, PrinterPairingCard, IntegrationStatusGrid, UpdateCheckCard, DevicePermissionChecklist | filled, testing_connection, update_available, force_update |

## Flows

```
F01 Transaksi Kasir Barcode -> Multi-Satuan / Grosir -> Pembayaran Tunai atau Midtrans -> Struk & Sync
    S01 (Login & Buka Shift) -> S02 (Scan Barcode / Pilih Produk & Satuan) -> S02 (Pilih Bayar Tunai / Midtrans QRIS / Split) -> S02 (Struk & Kirim Notif Telegram/FCM)
    happy path clicks: 4 (atau 2 dengan USB barcode scanner + bayar tunai pas)
    edge: stok menipis/habis, offline saat transaksi (masuk antrian IndexedDB), Midtrans timeout/pending, perubahan harga grosir saat qty naik, double tap tombol bayar

F02 Pengajuan Void / Refund dengan Approval Owner via Telegram
    S03 (Pilih Transaksi Paid) -> S03 (Ajukan Void/Refund + Alasan) -> Edge Function kirim pesan inline button ke Telegram Owner -> Owner tap Setujui/Tolak -> S03 update status & kembalikan stok otomatis
    happy path clicks: 3
    edge: owner menolak, timeout koneksi, transaksi sudah pernah di-void (idempotency), kasir offline mencoba void

F03 Penerimaan Barang / Stock Opname & Alert Stok Menipis
    S04 (Buka Tab Gudang/Opname atau Pembelian Supplier) -> S04 (Input Qty Fisik / Masuk) -> Update ledger stok -> Jika stok <= min_stock, Edge Function kirim alert Telegram & FCM
    happy path clicks: 3
    edge: selisih stok minus, satuan pembelian Dus dikonversi ke Pcs dasar

F04 Tutup Shift Kasir & Laporan Harian Otomatis
    S05 (Rekap kas sistem) -> S05 (Input uang fisik laci kasir) -> Konfirmasi Tutup Shift -> Edge Function kirim rekap shift ke Telegram & FCM Owner
    happy path clicks: 3
    edge: selisih kas kurang/lebih, masih ada transaksi Midtrans pending

F05 Smart Auto-Update Web/Asset GitHub & Force Update APK
    Launch App (Android/PC) -> Fetch version.json (no-store) -> Jika webVersion berubah: bersihkan HTTP cache saja tanpa hapus data/login/offline queue & reload -> Jika versionCode < minAndroidVersionCode: tampilkan popup wajib update link GitHub APK
    happy path clicks: 0 (otomatis) / 1 (tap Update APK)
    edge: perangkat sedang offline (tetap jalan dari cache lokal/IndexedDB), user menekan tombol Back pada dialog wajib update (dialog tidak bisa ditutup)
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, ghost, danger, success | default, hover, focus-visible, disabled, loading | all |
| Input / BarcodeField | text, number, currency, search, barcode | default, focus, error, disabled | S01, S02, S04, S05, S08, S09 |
| Card | default, interactive, metric, warning | default, hover, selected | all |
| Modal / BottomSheet | center-dialog (PC), bottom-sheet (mobile) | closed, open, non-dismissible (force update) | S01, S02, S03, S04, S05, S07, S08, S09 |
| Badge / StatusPill | neutral, accent, success, warning, danger | default | S02, S03, S04, S05, S09 |
| Toast / Banner | info, success, warning, danger | visible, dismissed | all |
| DataTable / MobileCardList | desktop-table, mobile-cards | loading, empty, filled | S03, S04, S05, S06, S07, S08 |
| NavigationShell | sidebar (PC), bottom-nav (Android) | expanded, collapsed, offline-indicator | all |

## Inferred data model

```
Outlet           id, name, address, phone, city, tax_rate_bps, receipt_footer, owner_id
                 evidence: S01 pemilihan cabang, S09 info struk
                 confidence: high

Profile/Employee id, outlet_id, full_name, email, phone, role (owner|manager|cashier|warehouse), pin_hash, is_active
                 evidence: S01 login & PIN, S07 manajemen staf & hak akses
                 confidence: high

Product          id, outlet_id, category_id, sku, barcode, name, base_unit, cost_price_idr, sell_price_idr, stock_qty, min_stock, image_url, is_active
                 evidence: S02 katalog retail & barcode, S04 form produk
                 confidence: high

ProductUnit      id, product_id, unit_name, conversion_qty, barcode, sell_price_idr
                 evidence: S02 multi-satuan, S04 konversi pcs/pack/dus
                 confidence: high

WholesaleTier    id, product_id, min_qty, unit_price_idr
                 evidence: S02 harga grosir bertingkat otomatis
                 confidence: high

Shift            id, outlet_id, cashier_id, opened_at, closed_at, opening_cash_idr, expected_cash_idr, actual_cash_idr, status (open|closed), notes
                 evidence: S01 buka shift, S05 tutup kasir
                 confidence: high

Transaction      id, outlet_id, shift_id, cashier_id, customer_id, invoice_no, status (paid|pending_payment|void_requested|voided|refunded), subtotal_idr, discount_idr, tax_idr, total_idr, payment_method, client_tx_id, synced_at
                 evidence: S02 checkout, S03 riwayat & void
                 confidence: high

TransactionItem  id, transaction_id, product_id, product_name, unit_name, conversion_qty, qty, unit_price_idr, cost_price_idr, discount_idr, subtotal_idr
                 evidence: S02 keranjang, S06 laporan laba rugi
                 confidence: high

Payment          id, transaction_id, provider (cash|midtrans_qris|midtrans_snap|transfer|split), amount_idr, paid_idr, change_idr, midtrans_order_id, midtrans_snap_token, midtrans_qris_url, status (pending|settled|failed|expired)
                 evidence: S02 multipayment & Midtrans
                 confidence: high

VoidRequest      id, transaction_id, requested_by, reason, request_type (void|refund), status (pending|approved|rejected), telegram_message_id, decided_by, decided_at
                 evidence: S03 pengajuan void, Telegram inline approval
                 confidence: high
```

Relationships: Outlet 1-n Product, Product 1-n ProductUnit, Product 1-n WholesaleTier, Outlet 1-n Shift, Shift 1-n Transaction, Transaction 1-n TransactionItem, Transaction 1-n Payment, Transaction 1-n VoidRequest.

## Feature matrix

See `features.csv`. Must: 18, should: 10, could: 3, skip: 2.

## Out of scope (cannot or should not be cloned)

- Integrasi resmi berlisensi GoFood/GrabFood/ShopeeFood partner API milik penyedia asli (ditandai `skip`).
- Layanan finansial & pencairan dana terregulasi milik penyedia asli seperti akun merchant internal mereka (diganti dengan integrasi resmi **Midtrans** memakai API key milik user sendiri).
- Aset merek dagang, nama, logo, warna khas, dan kode sumber biner milik aplikasi asli (diganti dengan implementasi clean-room dan konfigurasi branding netral editable via GitHub).

## Size

Screens 9, flows 5, entities 16. Hard parts: sinkronisasi offline-online (IndexedDB queue idempotency), cetak ESC/POS Bluetooth thermal dari WebView Android, webhook Midtrans + approval tombol Telegram real-time, serta auto-update cache web tanpa menghapus data lokal + force update APK. Size: M.
