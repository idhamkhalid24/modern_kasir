import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  Barcode,
  Camera,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import type { PaymentEntry, Product, Transaction } from "../types/pos";
import {
  formatDateKeyId,
  validateAttendanceLocation,
} from "../utils/attendancePolicy";
import {
  computeNegotiatedCheckoutAmounts,
  formatQty,
  formatRupiah,
  formatRupiahInput,
  parseRupiahDigits,
  sortProductsByBestSeller,
} from "../utils/pricing";

const BarcodeScannerModal = lazy(() =>
  import("../components/BarcodeScannerModal").then((m) => ({ default: m.BarcodeScannerModal })),
);
const MidtransModal = lazy(() =>
  import("../components/MidtransModal").then((m) => ({ default: m.MidtransModal })),
);
const ReceiptModal = lazy(() =>
  import("../components/ReceiptModal").then((m) => ({ default: m.ReceiptModal })),
);

export function PosPage() {
  const {
    activeOutlet,
    currentUser,
    categories,
    products,
    transactions,
    cart,
    cartTotals,
    addToCart,
    addBarcodeToCart,
    updateCartItem,
    removeCartItem,
    clearCart,
    checkoutCart,
    transactionGate,
    clockAttendance,
    requestAttendanceUnlock,
    lockOperatorScreen,
    logout,
    notify,
  } = usePos();

  const [search, setSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const isNegotiableMode = activeOutlet.pricingMode === "negotiable";

  const [gpsChecking, setGpsChecking] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat?: number; lng?: number; label: string }>({
    label: "Belum dicek",
  });
  const [clockingIn, setClockingIn] = useState(false);
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [sendingUnlock, setSendingUnlock] = useState(false);

  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [midtransState, setMidtransState] = useState<{
    transaction: Transaction;
    orderId?: string;
    qrisUrl?: string;
    redirectUrl?: string;
    error?: string;
  } | null>(null);

  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        barcodeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const rankedProducts = useMemo(
    () =>
      sortProductsByBestSeller(
        products.filter((p) => p.isActive),
        transactions,
      ),
    [products, transactions],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rankedProducts.filter(({ product: p }) => {
      if (activeCategory !== "all" && p.categoryId !== activeCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.units.some((u) => u.barcode.toLowerCase().includes(q))
      );
    });
  }, [rankedProducts, activeCategory, search]);

  const cartLinesByProduct = useMemo(() => {
    const map = new Map<string, typeof cart>();
    for (const item of cart) {
      const list = map.get(item.productId) || [];
      list.push(item);
      map.set(item.productId, list);
    }
    return map;
  }, [cart]);

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    addBarcodeToCart(barcodeInput);
    setBarcodeInput("");
  };

  // Payment modal state
  const [payStep, setPayStep] = useState<"nominal" | "method">("nominal");
  const [dealTotalStr, setDealTotalStr] = useState("");
  const [cashReceivedStr, setCashReceivedStr] = useState("");
  const [submittingPay, setSubmittingPay] = useState(false);

  const dealTotalNum = useMemo(() => parseRupiahDigits(dealTotalStr), [dealTotalStr]);
  const cashReceivedNum = useMemo(() => parseRupiahDigits(cashReceivedStr), [cashReceivedStr]);

  const paymentTotals = useMemo(() => {
    if (!isNegotiableMode) return cartTotals;
    return computeNegotiatedCheckoutAmounts(
      dealTotalNum,
      activeOutlet.taxRateBps,
      0,
      null,
      cartTotals.itemCount,
    );
  }, [isNegotiableMode, dealTotalNum, activeOutlet.taxRateBps, cartTotals]);

  const preparePaymentModal = () => {
    setPayStep("nominal");
    setDealTotalStr("");
    setCashReceivedStr("");
    setPayModalOpen(true);
  };

  const openPaymentModal = () => {
    if (!transactionGate.allowed) {
      notify("warning", transactionGate.message);
      return;
    }
    if (cart.length === 0) {
      notify("warning", "Tambahkan produk terlebih dahulu");
      return;
    }
    preparePaymentModal();
  };

  const handleProceedToMethodStep = () => {
    if (isNegotiableMode && dealTotalNum <= 0) {
      notify("warning", "Masukkan total harga transaksi terlebih dahulu");
      return;
    }
    if (paymentTotals.totalIdr <= 0) {
      notify("warning", "Total transaksi harus lebih dari Rp 0");
      return;
    }
    setPayStep("method");
  };

  const handleSelectPaymentMethod = async (
    selectedMethod: "cash" | "transfer" | "midtrans_qris",
  ) => {
    if (isNegotiableMode && dealTotalNum <= 0) {
      notify("warning", "Masukkan total harga transaksi terlebih dahulu");
      setPayStep("nominal");
      return;
    }
    const total = paymentTotals.totalIdr;
    const payments: PaymentEntry[] = [];

    if (selectedMethod === "cash") {
      if (cashReceivedNum > 0 && cashReceivedNum < total) {
        notify("warning", "Nominal uang diterima kurang dari total tagihan");
        setPayStep("nominal");
        return;
      }
      const paid = cashReceivedNum > 0 ? cashReceivedNum : total;
      payments.push({
        provider: "cash",
        amountIdr: total,
        paidIdr: paid,
        changeIdr: paid - total,
        status: "settled",
      });
    } else if (selectedMethod === "transfer") {
      payments.push({
        provider: "transfer",
        amountIdr: total,
        paidIdr: total,
        changeIdr: 0,
        status: "settled",
      });
    } else {
      payments.push({
        provider: "midtrans_qris",
        amountIdr: total,
        paidIdr: total,
        changeIdr: 0,
        status: "pending",
      });
    }

    setSubmittingPay(true);
    const res = await checkoutCart({
      paymentMethod: selectedMethod,
      payments,
      notes: "",
      midtransType: selectedMethod === "midtrans_qris" ? "qris" : undefined,
      negotiatedSubtotalIdr: isNegotiableMode ? dealTotalNum : undefined,
    });
    setSubmittingPay(false);

    if (!res.ok || !res.transaction) {
      notify("danger", res.error || "Gagal memproses transaksi");
      return;
    }

    setPayModalOpen(false);

    if (selectedMethod === "midtrans_qris") {
      setMidtransState({
        transaction: res.transaction,
        orderId: res.midtransData?.orderId,
        qrisUrl: res.midtransData?.qrisUrl,
        redirectUrl: res.midtransData?.redirectUrl,
        error: res.error,
      });
    } else {
      setReceiptTx(res.transaction);
      notify("success", `Transaksi ${res.transaction.invoiceNo} berhasil!`);
    }
  };

  const renderCartPanel = () => (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-accent" />
          <span className="font-bold text-text">Barang ({formatQty(cartTotals.itemCount)})</span>
          <span
            className={`rounded-pill px-2 py-0.5 text-[10px] font-bold ${
              isNegotiableMode
                ? "bg-amber-100 text-warning"
                : "bg-emerald-50 text-success"
            }`}
          >
            {isNegotiableMode ? "Harga Tawar" : "Harga Pas"}
          </span>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => clearCart()}
            title="Kosongkan daftar"
            className="rounded-md border border-border p-1.5 text-text-muted hover:bg-red-50 hover:text-danger"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Items List */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {cart.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center text-text-muted">
            <Barcode className="mb-2 h-10 w-10 opacity-30" />
            <p className="text-sm font-medium">Belum ada barang dipilih</p>
            <p className="text-xs">Scan barcode atau pilih produk di sebelah kiri</p>
          </div>
        ) : (
          cart.map((item) => {
            const product = products.find((p) => p.id === item.productId);
            return (
              <div
                key={item.lineId}
                className="rounded-md border border-border bg-bg/40 p-2.5 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-text">{item.productName}</div>
                    {!isNegotiableMode && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                        <span className="font-mono">{formatRupiah(item.unitPriceIdr)}</span>
                        {item.appliedTierLabel && (
                          <span className="rounded-pill bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-success">
                            {item.appliedTierLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeCartItem(item.lineId)}
                    className="text-text-muted hover:text-danger"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {product && product.units.length > 0 ? (
                      <select
                        value={item.unitId}
                        onChange={(e) =>
                          updateCartItem(item.lineId, {
                            unitId: e.target.value as string | "base",
                          })
                        }
                        className="rounded-sm border border-border bg-surface px-2 py-1 text-xs font-medium"
                      >
                        <option value="base">{product.baseUnit} (1)</option>
                        {product.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.unitName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="rounded-sm border border-border bg-surface px-2 py-1 text-xs text-text-muted">
                        {item.unitName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-md border border-border bg-surface">
                      <button
                        type="button"
                        onClick={() => updateCartItem(item.lineId, { qty: item.qty - 1 })}
                        className="px-2 py-1 text-text-muted hover:text-text"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={item.qty}
                        onChange={(e) =>
                          updateCartItem(item.lineId, { qty: Number(e.target.value) || 0 })
                        }
                        className="w-12 bg-transparent text-center font-mono text-xs font-bold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateCartItem(item.lineId, { qty: item.qty + 1 })}
                        className="px-2 py-1 text-text-muted hover:text-text"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {!isNegotiableMode && (
                      <div className="w-24 text-right font-mono text-xs font-bold text-text">
                        {formatRupiah(item.subtotalIdr)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Totals & Checkout */}
      <div className="border-t border-border bg-surface p-3.5">
        {!isNegotiableMode && (
          <div className="mb-2 flex justify-between text-base font-bold text-text">
            <span>Total Harga</span>
            <span className="font-mono text-accent">{formatRupiah(cartTotals.totalIdr)}</span>
          </div>
        )}

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={openPaymentModal}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-3 text-sm font-bold text-on-accent shadow-sm transition hover:opacity-95 disabled:opacity-40"
        >
          <Wallet className="h-4 w-4" />
          <span>
            {isNegotiableMode
              ? "Bayar (Isi Total)"
              : `Bayar ${cart.length > 0 ? formatRupiah(cartTotals.totalIdr) : ""}`}
          </span>
        </button>
      </div>
    </div>
  );

  const refreshGpsForGate = useCallback(async () => {
    setGpsChecking(true);
    const res = await getDeviceGpsCoordinates();
    setGpsCoords(res);
    setGpsChecking(false);
    return res;
  }, []);

  useEffect(() => {
    if (
      !transactionGate.allowed &&
      (transactionGate.reason === "needs_clock_in" ||
        transactionGate.reason === "missed_previous_day") &&
      gpsCoords.lat === undefined
    ) {
      void refreshGpsForGate();
    }
  }, [transactionGate.allowed, transactionGate.reason, gpsCoords.lat, refreshGpsForGate]);

  const gateLocStatus = validateAttendanceLocation({
    lat: gpsCoords.lat,
    lng: gpsCoords.lng,
    officeLat: activeOutlet.officeLat,
    officeLng: activeOutlet.officeLng,
    radiusMeters: activeOutlet.attendanceRadiusM,
  });

  const handleQuickClockIn = async () => {
    if (clockingIn) return;
    setClockingIn(true);
    try {
      let currentGps = gpsCoords;
      if (typeof currentGps.lat !== "number" || typeof currentGps.lng !== "number") {
        currentGps = await refreshGpsForGate();
      }
      await clockAttendance({
        clockType: "in",
        latitude: currentGps.lat,
        longitude: currentGps.lng,
        locationLabel: currentGps.label,
        note: "Absen masuk kasir",
      });
    } finally {
      setClockingIn(false);
    }
  };

  const handleOpenUnlockModal = () => {
    const missedDate = transactionGate.missedLock?.missedDate || "";
    setUnlockReason(
      missedDate
        ? `Saya tidak absen ${formatDateKeyId(missedDate)} (libur) dan ingin mulai kerja hari ini`
        : "Saya ingin membuka akses absen hari ini",
    );
    setUnlockModalOpen(true);
  };

  const handleSubmitUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingUnlock) return;
    setSendingUnlock(true);
    const res = await requestAttendanceUnlock(unlockReason);
    setSendingUnlock(false);
    if (res.ok) {
      setUnlockModalOpen(false);
    } else {
      notify("warning", res.message);
    }
  };

  if (!transactionGate.allowed && transactionGate.reason === "closed_today") {
    const closing = transactionGate.closingStatus.closing;
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="w-full max-w-md space-y-4 rounded-lg border border-amber-300 bg-surface p-6 text-center shadow-card">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-warning">
            <Lock className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-text">Transaksi Sudah Closing Hari Ini</h2>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              Akses kasir ditutup oleh <b>{closing?.closedByName || "Admin"}</b>
              {closing?.closedAt
                ? ` pada ${new Date(closing.closedAt).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })} WIB`
                : ""}
              . Hubungi Admin bila perlu membuka transaksi kembali.
            </p>
          </div>
          {closing?.note && (
            <div className="rounded-md bg-bg px-3 py-2 text-xs text-text-muted">
              Catatan: {closing.note}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={lockOperatorScreen}
              className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2.5 text-xs font-semibold text-text hover:border-accent"
            >
              <KeyRound className="h-4 w-4 text-accent" />
              <span>Ganti Shift (PIN)</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-danger"
            >
              <LogOut className="h-4 w-4" />
              <span>Keluar Akun</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (
    !transactionGate.allowed &&
    (transactionGate.reason === "needs_clock_in" ||
      transactionGate.reason === "missed_previous_day")
  ) {
    const missedLock = transactionGate.missedLock;
    const pendingUnlock = missedLock?.pendingRequest;

    return (
      <div className="flex h-full items-center justify-center overflow-y-auto p-4">
        <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-surface p-6 text-center shadow-card">
          <div>
            <div className="text-lg font-bold text-text">Halo, {currentUser?.fullName || "Staf"}!</div>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              Silakan lakukan <b>Absen Masuk</b> dalam radius{" "}
              <span className="font-mono font-semibold text-text">
                {activeOutlet.attendanceRadiusM}m
              </span>{" "}
              untuk membuka transaksi kasir hari ini.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 text-left text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-semibold text-text">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>
                  {gpsChecking
                    ? "Mengambil lokasi GPS..."
                    : typeof gpsCoords.lat === "number"
                      ? gateLocStatus.message
                      : gpsCoords.label}
                </span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-text-muted">
                Titik toko: {activeOutlet.officeLat.toFixed(6)}, {activeOutlet.officeLng.toFixed(6)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshGpsForGate()}
              disabled={gpsChecking}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-accent hover:border-accent disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${gpsChecking ? "animate-spin" : ""}`} />
              <span>Cek GPS</span>
            </button>
          </div>

          {missedLock && (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-left">
              <div className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div>
                  <div className="text-xs font-bold text-amber-900">Akses Kerja Terkunci</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-amber-800">
                    Tidak ada absen tanggal <b>{formatDateKeyId(missedLock.missedDate)}</b>{" "}
                    (libur). Kirim permohonan ke Admin untuk membuka akses absen &amp; transaksi.
                  </div>
                </div>
              </div>
              {pendingUnlock ? (
                <div className="rounded-md border border-amber-200 bg-surface px-3 py-2 text-[11px] text-amber-800">
                  <b>Menunggu Admin Buka Fitur</b>
                  <div className="mt-0.5 text-text-muted">Alasan: {pendingUnlock.reason}</div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenUnlockModal}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Minta Buka Fitur ke Admin</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={Boolean(missedLock) || clockingIn}
            onClick={handleQuickClockIn}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-success py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <MapPin className="h-4 w-4" />
            <span>{clockingIn ? "Memeriksa Lokasi GPS..." : "Absen Masuk Sekarang"}</span>
          </button>

          <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={lockOperatorScreen}
              className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2 text-xs font-semibold text-text hover:border-accent"
            >
              <KeyRound className="h-3.5 w-3.5 text-accent" />
              <span>Ganti Shift (PIN)</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-2 text-xs font-semibold text-danger"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar Akun</span>
            </button>
          </div>
        </div>

        {unlockModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={handleSubmitUnlock}
              className="w-full max-w-md space-y-3 rounded-lg bg-surface p-5 shadow-pop"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-text">Minta Buka Fitur Kerja</h3>
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="rounded-md p-1 text-text-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-text-muted">
                Kemarin ({formatDateKeyId(missedLock?.missedDate || "")}) tidak tercatat absen.
                Tuliskan alasan singkat agar Admin membuka akses absen hari ini.
              </p>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={220}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder="Alasan (min. 5 karakter)..."
                className="w-full rounded-md border border-border-input p-2.5 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="flex-1 rounded-md border border-border py-2.5 text-xs font-semibold text-text"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={sendingUnlock}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-accent py-2.5 text-xs font-bold text-on-accent disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingUnlock ? "Mengirim..." : "Kirim Permohonan"}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* Left: Barcode Input, Category Pills & Product Grid */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top Search & Barcode Scanner Bar */}
        <div className="border-b border-border bg-surface p-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={handleBarcodeSubmit} className="flex flex-1 gap-2">
              <div className="relative flex-1">
                <Barcode className="absolute left-3 top-2.5 h-4 w-4 text-accent" />
                <input
                  ref={barcodeRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Scan barcode USB/Bluetooth (Tekan F2) + Enter..."
                  className="w-full rounded-md border border-border-input bg-bg py-2 pl-9 pr-3 font-mono text-sm focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="flex items-center gap-1.5 rounded-md border border-accent bg-teal-50 px-3 py-2 text-xs font-semibold text-accent hover:bg-teal-100"
              >
                <Camera className="h-4 w-4" />
                <span>Kamera</span>
              </button>
            </form>

            <div className="relative sm:w-56">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama / SKU..."
                className="w-full rounded-md border border-border bg-bg py-2 pl-9 pr-3 text-sm focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className={`shrink-0 rounded-pill px-3 py-1 text-xs font-semibold transition ${
                activeCategory === "all"
                  ? "bg-accent text-on-accent"
                  : "border border-border bg-bg text-text-muted hover:text-text"
              }`}
            >
              Semua ({products.filter((p) => p.isActive).length})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCategory(c.id)}
                className={`shrink-0 rounded-pill px-3 py-1 text-xs font-semibold transition ${
                  activeCategory === c.id
                    ? "bg-accent text-on-accent"
                    : "border border-border bg-bg text-text-muted hover:text-text"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className={`flex-1 overflow-y-auto p-3 ${cart.length > 0 ? "pb-24 lg:pb-3" : ""}`}>
          {filteredProducts.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-text-muted">
              <p className="text-sm font-medium">Produk tidak ditemukan</p>
              <p className="text-xs">Coba kata kunci lain atau tambah produk di menu Produk & Stok</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.map(({ product: p, isBestSeller }: { product: Product; isBestSeller: boolean }) => {
                const isLow = p.stockQty <= p.minStock;
                const productLines = cartLinesByProduct.get(p.id) || [];
                const baseLine = productLines.find((line) => line.unitId === "base");
                const activeLine = baseLine || productLines[0] || null;
                const inCart = productLines.length > 0;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between rounded-md border bg-surface p-3 shadow-card transition hover:border-accent ${
                      inCart
                        ? "border-accent ring-1 ring-accent/30"
                        : isBestSeller
                          ? "border-amber-300"
                          : "border-border"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => addToCart(p, "base", 1)}
                      className="text-left"
                    >
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1 font-mono text-[10px] text-text-muted">
                          {isBestSeller && (
                            <span className="inline-flex items-center gap-0.5 rounded-pill bg-amber-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-amber-800">
                              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                              Terlaris
                            </span>
                          )}
                          <span>{p.sku}</span>
                        </span>
                        <span
                          className={`rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                            isLow ? "bg-red-100 text-danger" : "bg-bg text-text-muted"
                          }`}
                        >
                          Stok {formatQty(p.stockQty)} {p.baseUnit}
                        </span>
                      </div>
                      <div className="line-clamp-2 text-sm font-semibold text-text">{p.name}</div>
                      {!isNegotiableMode && (
                        <>
                          <div className="mt-1.5 font-mono text-sm font-bold text-accent">
                            {formatRupiah(p.sellPriceIdr)}
                            <span className="text-[11px] font-normal text-text-muted">
                              /{p.baseUnit}
                            </span>
                          </div>
                          {p.wholesaleTiers.length > 0 && (
                            <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-success">
                              <Layers className="h-3 w-3" />
                              <span>
                                Grosir {p.wholesaleTiers[0].minQty}+ @{" "}
                                {formatRupiah(p.wholesaleTiers[0].unitPriceIdr)}
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </button>

                    {activeLine && (
                      <div className="mt-2 flex items-center justify-between gap-1 rounded-md border border-accent/20 bg-teal-50/60 px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => updateCartItem(activeLine.lineId, { qty: activeLine.qty - 1 })}
                          aria-label={`Kurangi ${p.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-sm bg-surface text-danger shadow-sm hover:bg-red-50 active:scale-95"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="truncate px-1 font-mono text-xs font-bold text-accent">
                          {formatQty(activeLine.qty)} {activeLine.unitName}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(p, activeLine.unitId, 1)}
                          aria-label={`Tambah ${p.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-sm bg-accent text-on-accent shadow-sm hover:opacity-90 active:scale-95"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {p.units.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-border pt-2">
                        {p.units.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => addToCart(p, u.id, 1)}
                            className="rounded-sm border border-border bg-bg px-1.5 py-0.5 text-[10px] font-medium text-text hover:border-accent hover:text-accent"
                          >
                            +{u.unitName}
                            {isNegotiableMode ? "" : ` (${formatRupiah(u.sellPriceIdr)})`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Sticky Cart on PC (>= 1024px) */}
      <div className="hidden w-[380px] shrink-0 border-l border-border xl:w-[420px] lg:block">
        {renderCartPanel()}
      </div>

      {/* Floating Action Bar on Android/Mobile (< 1024px) */}
      {cart.length > 0 && (
        <div className="fixed bottom-16 left-3 right-3 z-20 flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => {
              clearCart();
              notify("info", "Pesanan dibatalkan");
            }}
            aria-label="Batalkan dan kosongkan pesanan"
            title="Batalkan / Kosongkan pesanan"
            className="flex h-12 shrink-0 items-center justify-center gap-1 rounded-lg border border-red-200 bg-surface px-3 text-xs font-bold text-danger shadow-pop active:scale-95"
          >
            <X className="h-4 w-4" />
            <span>Batal</span>
          </button>
          <button
            type="button"
            onClick={openPaymentModal}
            className="flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg bg-accent px-3.5 text-on-accent shadow-pop active:scale-[0.99]"
          >
            <div className="flex shrink-0 items-center gap-1.5">
              <ShoppingBag className="h-4 w-4" />
              <span className="text-sm font-bold">{formatQty(cartTotals.itemCount)} Item</span>
            </div>
            <span className="truncate font-mono text-sm font-bold">
              {isNegotiableMode
                ? "Bayar ->"
                : `${formatRupiah(cartTotals.totalIdr)} · Bayar ->`}
            </span>
          </button>
        </div>
      )}

      {/* Payment Modal */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-surface p-5 shadow-pop">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-text">
                {payStep === "nominal" ? "Pembayaran" : "Pilih Metode Pembayaran"}
              </h2>
              <button
                type="button"
                disabled={submittingPay}
                onClick={() => setPayModalOpen(false)}
                className="rounded-md p-1 text-text-muted disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {payStep === "nominal" ? (
              <div className="space-y-4">
                {isNegotiableMode ? (
                  <div className="space-y-2 rounded-md border border-border bg-bg p-3">
                    <label className="block text-xs font-semibold text-text-muted">
                      Total Harga
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      value={dealTotalStr}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setDealTotalStr(formatRupiahInput(e.target.value))}
                      placeholder="Rp 0"
                      className="w-full rounded-md border border-border-input bg-surface px-3 py-2.5 text-center font-mono text-xl font-bold text-accent focus:border-accent focus:outline-none"
                    />
                    {paymentTotals.taxIdr > 0 && (
                      <div className="space-y-0.5 border-t border-border pt-2 text-xs">
                        <div className="flex justify-between text-text-muted">
                          <span>Pajak</span>
                          <span className="font-mono">{formatRupiah(paymentTotals.taxIdr)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-text">
                          <span>Total Akhir</span>
                          <span className="font-mono text-accent">
                            {formatRupiah(paymentTotals.totalIdr)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-md bg-bg p-3 text-center">
                    <div className="text-xs text-text-muted">Total Harga</div>
                    <div className="font-mono text-2xl font-bold text-accent">
                      {formatRupiah(paymentTotals.totalIdr)}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-text-muted">
                      Uang Diterima (opsional)
                    </label>
                    {cashReceivedNum > 0 && (
                      <button
                        type="button"
                        onClick={() => setCashReceivedStr("")}
                        className="text-xs font-semibold text-text-muted hover:text-danger"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cashReceivedStr}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setCashReceivedStr(formatRupiahInput(e.target.value))}
                    placeholder="Boleh kosong / Rp 0"
                    className="w-full rounded-md border border-border-input bg-surface px-3 py-2.5 font-mono text-base font-bold text-text focus:border-accent focus:outline-none"
                  />
                  {paymentTotals.totalIdr > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        paymentTotals.totalIdr,
                        Math.ceil(paymentTotals.totalIdr / 10000) * 10000,
                        50000,
                        100000,
                      ]
                        .filter((amt, idx, arr) => amt > 0 && (idx === 0 || arr.indexOf(amt) === idx))
                        .map((amt, i) => (
                          <button
                            key={`${amt}-${i}`}
                            type="button"
                            onClick={() => setCashReceivedStr(formatRupiahInput(amt))}
                            className="rounded-pill border border-border bg-bg px-2.5 py-1 font-mono text-xs font-semibold hover:border-accent"
                          >
                            {i === 0 ? "Uang Pas" : formatRupiah(amt)}
                          </button>
                        ))}
                    </div>
                  )}
                  <div
                    className={`flex justify-between rounded-md px-3 py-2 text-sm font-bold ${
                      cashReceivedNum > 0 && cashReceivedNum < paymentTotals.totalIdr
                        ? "bg-amber-50 text-warning"
                        : "bg-emerald-50 text-success"
                    }`}
                  >
                    <span>
                      {cashReceivedNum > 0 && cashReceivedNum < paymentTotals.totalIdr
                        ? "Kurang"
                        : "Kembalian"}
                    </span>
                    <span className="font-mono">
                      {cashReceivedNum > 0 && cashReceivedNum < paymentTotals.totalIdr
                        ? formatRupiah(paymentTotals.totalIdr - cashReceivedNum)
                        : formatRupiah(
                            cashReceivedNum > 0
                              ? Math.max(0, cashReceivedNum - paymentTotals.totalIdr)
                              : 0,
                          )}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleProceedToMethodStep}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-3 text-sm font-bold text-on-accent shadow-sm transition hover:opacity-95"
                >
                  <Wallet className="h-4 w-4" />
                  <span>Bayar</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5 rounded-md border border-border bg-bg p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">Total Harga</span>
                    <span className="font-mono text-lg font-bold text-accent">
                      {formatRupiah(paymentTotals.totalIdr)}
                    </span>
                  </div>
                  {cashReceivedNum > 0 && (
                    <>
                      <div className="flex items-center justify-between text-xs text-text-muted">
                        <span>Uang Diterima</span>
                        <span className="font-mono font-semibold text-text">
                          {formatRupiah(cashReceivedNum)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs font-bold text-success">
                        <span>Kembalian</span>
                        <span className="font-mono">
                          {formatRupiah(Math.max(0, cashReceivedNum - paymentTotals.totalIdr))}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "cash" as const, label: "Tunai", icon: Banknote },
                    { id: "transfer" as const, label: "Transfer", icon: Landmark },
                    { id: "midtrans_qris" as const, label: "QRIS", icon: QrCode },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={submittingPay}
                        onClick={() => handleSelectPaymentMethod(m.id)}
                        className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-4 text-sm font-bold text-text shadow-xs transition hover:border-accent hover:bg-teal-50 hover:text-accent active:scale-95 disabled:opacity-50"
                      >
                        <Icon className="h-5 w-5 text-accent" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={submittingPay}
                  onClick={() => setPayStep("nominal")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-surface py-2.5 text-xs font-semibold text-text-muted hover:text-text disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{submittingPay ? "Memproses pembayaran..." : "Ubah Nominal"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {scannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onDetected={(code) => addBarcodeToCart(code)}
          />
        </Suspense>
      )}

      {midtransState && (
        <Suspense fallback={null}>
          <MidtransModal
            state={midtransState}
            onClose={() => setMidtransState(null)}
            onPaidSuccess={(tx) => {
              setMidtransState(null);
              setReceiptTx(tx);
            }}
          />
        </Suspense>
      )}

      {receiptTx && (
        <Suspense fallback={null}>
          <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
        </Suspense>
      )}
    </div>
  );
}
