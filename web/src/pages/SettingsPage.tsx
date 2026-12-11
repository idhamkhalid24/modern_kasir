import React, { useEffect, useState } from "react";
import {
  Bell,
  Bluetooth,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  GitBranch,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import type { PricingMode } from "../types/pos";
import { DEFAULT_ACTION_PIN, isAdminRole } from "../utils/roles";
import {
  getDeviceGpsCoordinates,
  listBluetoothPrinters,
  openExternalApkDownload,
  printEscPosThermal,
  triggerNativeCheckUpdates,
  type BluetoothPrinterDevice,
} from "../services/androidBridge";

export function SettingsPage() {
  const {
    currentUser,
    isDemoMode,
    supabaseConnected,
    brand,
    deviceInfo,
    updateState,
    refreshGitHubConfig,
    applyWebOtaUpdate,
    integrations,
    saveIntegrations,
    activeOutlet,
    updateOutlet,
    keepScreenOn,
    toggleKeepScreenOn,
    sendTestNotification,
    confirmActionPin,
    notify,
  } = usePos();

  const [sbUrl, setSbUrl] = useState(integrations.supabaseUrl);
  const [sbAnon, setSbAnon] = useState(integrations.supabaseAnonKey);
  const [showSbAnon, setShowSbAnon] = useState(false);
  const [midKey, setMidKey] = useState(integrations.midtransClientKey);
  const [midProd, setMidProd] = useState(integrations.midtransIsProduction);
  const [ghRepo, setGhRepo] = useState(integrations.githubRepo);

  useEffect(() => {
    setSbUrl(integrations.supabaseUrl);
    setSbAnon(integrations.supabaseAnonKey);
    setMidKey(integrations.midtransClientKey);
    setMidProd(integrations.midtransIsProduction);
    setGhRepo(integrations.githubRepo);
  }, [
    integrations.supabaseUrl,
    integrations.supabaseAnonKey,
    integrations.midtransClientKey,
    integrations.midtransIsProduction,
    integrations.githubRepo,
  ]);

  const [outletName, setOutletName] = useState(activeOutlet.name);
  const [outletAddr, setOutletAddr] = useState(activeOutlet.address);
  const [outletPhone, setOutletPhone] = useState(activeOutlet.phone);
  const [tgChatId, setTgChatId] = useState(activeOutlet.telegramChatId);
  const [receiptHeader, setReceiptHeader] = useState(activeOutlet.receiptHeader);
  const [receiptFooter, setReceiptFooter] = useState(activeOutlet.receiptFooter);
  const [taxRatePct, setTaxRatePct] = useState(String(activeOutlet.taxRateBps / 100));
  const [pricingMode, setPricingMode] = useState<PricingMode>(activeOutlet.pricingMode);
  const [actionPin, setActionPin] = useState(activeOutlet.actionPin || DEFAULT_ACTION_PIN);
  const [showActionPin, setShowActionPin] = useState(false);
  const [officeLat, setOfficeLat] = useState(String(activeOutlet.officeLat));
  const [officeLng, setOfficeLng] = useState(String(activeOutlet.officeLng));
  const [attendanceRadiusM, setAttendanceRadiusM] = useState(String(activeOutlet.attendanceRadiusM));

  useEffect(() => {
    setOutletName(activeOutlet.name);
    setOutletAddr(activeOutlet.address);
    setOutletPhone(activeOutlet.phone);
    setTgChatId(activeOutlet.telegramChatId);
    setReceiptHeader(activeOutlet.receiptHeader);
    setReceiptFooter(activeOutlet.receiptFooter);
    setTaxRatePct(String(activeOutlet.taxRateBps / 100));
    setPricingMode(activeOutlet.pricingMode);
    setActionPin(activeOutlet.actionPin || DEFAULT_ACTION_PIN);
    setOfficeLat(String(activeOutlet.officeLat));
    setOfficeLng(String(activeOutlet.officeLng));
    setAttendanceRadiusM(String(activeOutlet.attendanceRadiusM));
  }, [activeOutlet]);

  const [printers, setPrinters] = useState<BluetoothPrinterDevice[]>(() => listBluetoothPrinters());

  const handleSaveBackend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await confirmActionPin("Simpan koneksi Supabase, Midtrans & GitHub"))) return;
    saveIntegrations({
      supabaseUrl: sbUrl.trim(),
      supabaseAnonKey: sbAnon.trim(),
      midtransClientKey: midKey.trim(),
      midtransIsProduction: midProd,
      githubRepo: ghRepo.trim(),
    });
  };

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPin = actionPin.trim();
    if (trimmedPin.length < 3) {
      notify("warning", "PIN keamanan minimal 3 karakter/angka");
      return;
    }
    const parsedLat = Number(officeLat);
    const parsedLng = Number(officeLng);
    const parsedRadius = Math.max(20, Math.round(Number(attendanceRadiusM) || 200));
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      notify("warning", "Koordinat titik absen harus berupa angka yang valid");
      return;
    }
    if (!(await confirmActionPin("Simpan perubahan pengaturan toko"))) return;
    await updateOutlet({
      name: outletName,
      address: outletAddr,
      phone: outletPhone,
      telegramChatId: tgChatId,
      receiptHeader,
      receiptFooter,
      taxRateBps: Math.max(0, Math.round(Number(taxRatePct || 0) * 100)),
      pricingMode,
      actionPin: trimmedPin,
      officeLat: parsedLat,
      officeLng: parsedLng,
      attendanceRadiusM: parsedRadius,
    });
  };

  const handleScanPrinters = () => {
    const found = listBluetoothPrinters();
    setPrinters(found);
    if (found.length === 0) {
      notify(
        "info",
        deviceInfo.isAndroidApk
          ? "Belum ada printer Bluetooth terpasang di Pengaturan Android."
          : "Scan Bluetooth native tersedia di Android APK. Di PC gunakan print dialog browser.",
      );
    }
  };

  const handleTestPrint = () => {
    const res = printEscPosThermal({
      printerMac: integrations.printerMac,
      paperWidthMm: integrations.printerWidthMm,
      storeName: activeOutlet.name,
      storeAddress: activeOutlet.address,
      storePhone: activeOutlet.phone,
      headerText: activeOutlet.receiptHeader,
      footerText: activeOutlet.receiptFooter,
      invoiceNo: "TEST-PRINT-001",
      dateLabel: new Date().toLocaleString("id-ID"),
      cashierName: "Admin",
      customerName: "Tes Printer",
      items: [
        {
          name: "Contoh Item Retail",
          qtyLabel: "1 Pcs",
          priceLabel: "Rp 10.000",
          subtotalLabel: "Rp 10.000",
        },
      ],
      subtotalLabel: "Rp 10.000",
      discountLabel: "Rp 0",
      taxLabel: "Rp 0",
      totalLabel: "Rp 10.000",
      paymentLabel: "TUNAI",
      paidLabel: "Rp 10.000",
      changeLabel: "Rp 0",
    });
    notify(res.ok ? "success" : "warning", res.message);
  };

  const canManageAdminSettings = isAdminRole(currentUser?.role);
  const canManageBackendCredentials =
    canManageAdminSettings && (!isDemoMode || !supabaseConnected);

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">
          {canManageAdminSettings
            ? "Pengaturan Backend, Printer & Update GitHub"
            : "Pengaturan Printer & Update Aplikasi"}
        </h1>
        <p className="text-xs text-text-muted">
          {canManageAdminSettings
            ? "Isi kredensial Supabase, Midtrans, Telegram, dan cek update aplikasi dari GitHub tanpa menghapus data lokal."
            : "Atur printer struk Bluetooth perangkat Anda dan cek pembaruan aplikasi."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Kredensial Supabase, Midtrans, GitHub (Khusus Owner/Manager Cloud, atau saat server belum terisi) */}
        {canManageBackendCredentials ? (
        <form
          onSubmit={handleSaveBackend}
          className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-text">
              <Database className="h-5 w-5 text-accent" />
              <span>Koneksi Supabase, Midtrans & GitHub</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!(await confirmActionPin("Reset server Supabase ke default"))) return;
                saveIntegrations({ supabaseUrl: "", supabaseAnonKey: "" });
              }}
              title="Kembalikan URL & Anon Key ke server default bawaan aplikasi"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1 text-[11px] font-semibold text-text-muted hover:text-text"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Default</span>
            </button>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">Supabase URL</label>
            <input
              value={sbUrl}
              onChange={(e) => setSbUrl(e.target.value)}
              placeholder="https://YOUR_PROJECT.supabase.co"
              className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              Supabase Anon Key
            </label>
            <div className="relative">
              <input
                type={showSbAnon ? "text" : "password"}
                value={sbAnon}
                onChange={(e) => setSbAnon(e.target.value)}
                placeholder="eyJhbGciOi..."
                className="w-full rounded-md border border-border-input py-2 pl-3 pr-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowSbAnon((prev) => !prev)}
                aria-label={showSbAnon ? "Sembunyikan Anon Key" : "Lihat Anon Key"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text"
              >
                {showSbAnon ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Midtrans Client Key
              </label>
              <input
                value={midKey}
                onChange={(e) => setMidKey(e.target.value)}
                placeholder="SB-Mid-client-..."
                className="w-full rounded-md border border-border px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Repo GitHub (user/repo)
              </label>
              <input
                value={ghRepo}
                onChange={(e) => setGhRepo(e.target.value)}
                placeholder="username/pos-app"
                className="w-full rounded-md border border-border px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-text">
            <input
              type="checkbox"
              checked={midProd}
              onChange={(e) => setMidProd(e.target.checked)}
            />
            <span>Gunakan Midtrans Production Mode (centang jika bukan Sandbox)</span>
          </label>
          <p className="text-[11px] text-text-muted">
            Catatan keamanan: Midtrans Server Key, Telegram Bot Token, dan Firebase Service Account
            disimpan aman di <b>Supabase Edge Function Secrets</b> (bukan di aplikasi klien).
          </p>
          <button
            type="submit"
            className="w-full rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
          >
            Simpan Koneksi Backend
          </button>
        </form>
        ) : canManageAdminSettings ? (
          <div className="space-y-2 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2 font-bold text-text">
              <Database className="h-5 w-5 text-accent" />
              <span>Koneksi Server &amp; Integrasi</span>
            </div>
            <p className="text-xs text-text-muted">
              Kredensial Supabase &amp; Midtrans disembunyikan pada <b>Mode Demo</b> demi keamanan.
              Silakan login dengan akun <b>Owner Cloud</b> untuk melihat atau mengubah pengaturan server.
            </p>
          </div>
        ) : null}

        {/* 2. Info Toko, Struk & Telegram Chat ID */}
        {canManageAdminSettings && (
        <form
          onSubmit={handleSaveOutlet}
          className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-text">
              <Bell className="h-5 w-5 text-accent" />
              <span>Outlet, Struk & Bot Telegram</span>
            </div>
            <button
              type="button"
              onClick={sendTestNotification}
              className="rounded-md border border-accent bg-teal-50 px-2.5 py-1 text-xs font-semibold text-accent"
            >
              Tes Telegram & FCM
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Nama Toko</label>
              <input
                value={outletName}
                onChange={(e) => setOutletName(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">No Telepon</label>
              <input
                value={outletPhone}
                onChange={(e) => setOutletPhone(e.target.value)}
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">Alamat Toko</label>
            <input
              value={outletAddr}
              onChange={(e) => setOutletAddr(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Telegram Chat ID Owner/Grup
              </label>
              <input
                value={tgChatId}
                onChange={(e) => setTgChatId(e.target.value)}
                placeholder="-100123456789"
                className="w-full rounded-md border border-border px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Pajak PPN (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(e.target.value)}
                className="w-full rounded-md border border-border px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">Header Struk</label>
            <input
              value={receiptHeader}
              onChange={(e) => setReceiptHeader(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">Footer Struk</label>
            <input
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full rounded-md border border-border px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-muted">
              Metode Harga Transaksi Kasir
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPricingMode("negotiable")}
                className={`rounded-md border p-2.5 text-left transition ${
                  pricingMode === "negotiable"
                    ? "border-accent bg-teal-50 text-accent"
                    : "border-border bg-bg text-text"
                }`}
              >
                <div className="text-xs font-bold">Harga Tawar (Input Manual)</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Total harga transaksi diinput manual oleh kasir saat pembayaran.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPricingMode("fixed")}
                className={`rounded-md border p-2.5 text-left transition ${
                  pricingMode === "fixed"
                    ? "border-accent bg-teal-50 text-accent"
                    : "border-border bg-bg text-text"
                }`}
              >
                <div className="text-xs font-bold">Harga Pas (Sesuai Aplikasi)</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Harga otomatis mengikuti katalog &amp; grosir, tidak bisa ditawar.
                </div>
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-muted">
              PIN Keamanan Perubahan &amp; Hapus (Default: {DEFAULT_ACTION_PIN})
            </label>
            <div className="relative">
              <input
                type={showActionPin ? "text" : "password"}
                inputMode="numeric"
                required
                minLength={3}
                value={actionPin}
                onChange={(e) => setActionPin(e.target.value)}
                placeholder="Minimal 3 digit (misal: 123)"
                className="w-full rounded-md border border-border-input py-2 pl-3 pr-9 font-mono text-sm font-bold"
              />
              <button
                type="button"
                onClick={() => setShowActionPin((prev) => !prev)}
                aria-label={showActionPin ? "Sembunyikan PIN" : "Lihat PIN"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text"
              >
                {showActionPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-text-muted">
              Wajib dimasukkan setiap kali Admin atau Karyawan mengubah atau menghapus data.
            </p>
          </div>
          <div className="space-y-2 rounded-md border border-border bg-bg/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-text">
                <MapPin className="h-3.5 w-3.5 text-accent" />
                <span>Titik Koordinat &amp; Radius Absensi Staff</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await getDeviceGpsCoordinates();
                  if (typeof res.lat === "number" && typeof res.lng === "number") {
                    setOfficeLat(res.lat.toFixed(6));
                    setOfficeLng(res.lng.toFixed(6));
                    notify("success", `Titik GPS diambil: ${res.lat.toFixed(6)}, ${res.lng.toFixed(6)}`);
                  } else {
                    notify("warning", res.label);
                  }
                }}
                className="rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-accent hover:border-accent"
              >
                Pakai Lokasi Sekarang
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-text-muted">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={officeLat}
                  onChange={(e) => setOfficeLat(e.target.value)}
                  className="w-full rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-text-muted">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={officeLng}
                  onChange={(e) => setOfficeLng(e.target.value)}
                  className="w-full rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-text-muted">Radius (meter)</label>
                <input
                  type="number"
                  min={20}
                  max={5000}
                  value={attendanceRadiusM}
                  onChange={(e) => setAttendanceRadiusM(e.target.value)}
                  className="w-full rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <p className="text-[11px] text-text-muted">
              Default mengikuti titik kantor <span className="font-mono">-6.786168, 106.780918</span> (radius{" "}
              <span className="font-mono">200m</span>).
            </p>
          </div>
          <button
            type="submit"
            className="w-full rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
          >
            Simpan Pengaturan Toko
          </button>
        </form>
        )}

        {/* 3. Printer Thermal & Perangkat */}
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-text">
              <Printer className="h-5 w-5 text-accent" />
              <span>Printer Thermal Bluetooth & Layar</span>
            </div>
            <button
              type="button"
              onClick={handleScanPrinters}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1 text-xs font-semibold"
            >
              <Bluetooth className="h-3.5 w-3.5 text-accent" />
              <span>Scan Bluetooth</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Ukuran Kertas</label>
              <select
                value={integrations.printerWidthMm}
                onChange={(e) =>
                  saveIntegrations({ printerWidthMm: Number(e.target.value) === 80 ? 80 : 58 })
                }
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              >
                <option value={58}>Thermal 58mm</option>
                <option value={80}>Thermal 80mm</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Printer Terpilih
              </label>
              <select
                value={integrations.printerMac}
                onChange={(e) => {
                  const found = printers.find((p) => p.address === e.target.value);
                  saveIntegrations({
                    printerMac: e.target.value,
                    printerName: found?.name || "",
                  });
                }}
                className="w-full rounded-md border border-border px-3 py-2 text-xs"
              >
                <option value="">Default / Browser Print</option>
                {printers.map((p) => (
                  <option key={p.address} value={p.address}>
                    {p.name} ({p.address})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-text">
            <input
              type="checkbox"
              checked={keepScreenOn}
              onChange={(e) => toggleKeepScreenOn(e.target.checked)}
            />
            <span>Keep Screen On (Layar tetap menyala selama kasir dibuka di Android)</span>
          </label>

          <button
            type="button"
            onClick={handleTestPrint}
            className="w-full rounded-md border border-accent bg-teal-50 py-2 text-sm font-semibold text-accent"
          >
            Tes Cetak Struk
          </button>
        </div>

        {/* 4. GitHub Assets, OTA Update & Izin Android */}
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-text">
              <GitBranch className="h-5 w-5 text-accent" />
              <span>Aset GitHub, Auto-Update & Android</span>
            </div>
            <button
              type="button"
              onClick={() => {
                refreshGitHubConfig();
                triggerNativeCheckUpdates();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5 text-accent" />
              <span>Cek Update</span>
            </button>
          </div>

          <div className="space-y-1.5 rounded-md bg-bg p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-text-muted">Brand Aktif (GitHub brand.json)</span>
              <span className="font-semibold text-text">{brand.appName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Platform</span>
              <span className="font-mono font-semibold text-text">
                {deviceInfo.isAndroidApk
                  ? `Android APK v${deviceInfo.versionName} (${deviceInfo.versionCode})`
                  : "Web / PC Browser"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Versi Web GitHub</span>
              <span className="font-mono text-text">
                {updateState.manifest?.webVersion || "dev-local"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Versi APK Terbaru di GitHub</span>
              <span className="font-mono text-text">
                v{updateState.manifest?.latestAndroidVersionName || "1.0.0"} (Build{" "}
                {updateState.manifest?.latestAndroidVersionCode || 1})
              </span>
            </div>
          </div>

          {canManageAdminSettings && deviceInfo.fcmToken && (
            <div className="rounded-md border border-border bg-bg p-2.5 text-[11px]">
              <div className="mb-1 flex items-center gap-1 font-semibold text-text">
                <Smartphone className="h-3.5 w-3.5 text-accent" />
                <span>Firebase FCM Token Perangkat Ini:</span>
              </div>
              <div className="break-all font-mono text-text-muted">{deviceInfo.fcmToken}</div>
            </div>
          )}

          <div className="rounded-md border border-border p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-text">
              <ShieldCheck className="h-4 w-4 text-success" />
              <span>Checklist Izin Aplikasi Android POS</span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[11px] text-text-muted">
              {[
                "Kamera (Barcode & Absen)",
                "Bluetooth (Printer Thermal)",
                "Lokasi GPS (Absensi & Outlet)",
                "Internet & Network State",
                "Penyimpanan / Media",
                "Notifikasi Push (FCM)",
                "Wake Lock (Layar Aktif)",
                "Install APK Update GitHub",
              ].map((perm) => (
                <div key={perm} className="flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-success" />
                  <span>{perm}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {updateState.hasWebUpdate && (
              <button
                type="button"
                onClick={applyWebOtaUpdate}
                className="flex-1 rounded-md bg-accent py-2 text-xs font-bold text-on-accent"
              >
                Terapkan Update Web Tanpa Hapus Data
              </button>
            )}
            {updateState.manifest?.apkDownloadUrl && (
              <button
                type="button"
                onClick={() => openExternalApkDownload(updateState.manifest!.apkDownloadUrl)}
                className="flex-1 rounded-md border border-border bg-bg py-2 text-xs font-semibold text-text"
              >
                Download APK dari GitHub
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
