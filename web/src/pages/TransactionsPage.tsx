import { Suspense, lazy, useMemo, useState } from "react";
import { Printer, QrCode, Search, Trash2 } from "lucide-react";
import { usePos } from "../context/PosContext";

const ReceiptModal = lazy(() =>
  import("../components/ReceiptModal").then((m) => ({ default: m.ReceiptModal })),
);
const MidtransModal = lazy(() =>
  import("../components/MidtransModal").then((m) => ({ default: m.MidtransModal })),
);
import type { Transaction } from "../types/pos";
import { getStoredMidtransState, type MidtransModalState } from "../utils/midtransState";
import { formatQty, formatRupiah } from "../utils/pricing";
import { isAdminRole } from "../utils/roles";
import { getVisibleTransactionsForUser, isSameLocalCalendarDay } from "../utils/transactionFilters";
import { shouldRestoreStockOnDelete } from "../utils/transactionRollback";

export function TransactionsPage() {
  const {
    transactions,
    currentUser,
    deleteTransaction,
    simulateMidtransSettled,
    confirmActionPin,
    isDemoMode,
  } = usePos();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState<"all" | "today">("all");
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [midtransState, setMidtransState] = useState<MidtransModalState | null>(null);

  const isAdmin = isAdminRole(currentUser?.role);

  const baseTransactions = useMemo(
    () => getVisibleTransactionsForUser(transactions, currentUser),
    [transactions, currentUser],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return baseTransactions.filter((t) => {
      if (isAdmin && dateFilter === "today" && !isSameLocalCalendarDay(t.createdAt)) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.invoiceNo.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.cashierName.toLowerCase().includes(q)
      );
    });
  }, [baseTransactions, isAdmin, dateFilter, query, statusFilter]);

  const statusBadge = (status: Transaction["status"]) => {
    const map: Record<Transaction["status"], { label: string; cls: string }> = {
      paid: { label: "Lunas", cls: "bg-emerald-50 text-success" },
      pending_payment: { label: "Menunggu Bayar", cls: "bg-amber-50 text-warning" },
      void_requested: { label: "Dibatalkan", cls: "bg-amber-100 text-warning" },
      voided: { label: "Dibatalkan", cls: "bg-red-50 text-danger" },
      refunded: { label: "Refund", cls: "bg-red-50 text-danger" },
    };
    const item = map[status];
    return (
      <span className={`rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${item.cls}`}>
        {item.label}
      </span>
    );
  };

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-bold text-text">Riwayat Transaksi</h1>
          <p className="text-xs text-text-muted">
            {isAdmin
              ? "Admin melihat seluruh riwayat transaksi (hari ini & sebelumnya). Cetak ulang struk atau hapus transaksi."
              : `Menampilkan transaksi hari ini oleh ${currentUser?.fullName || "Anda"}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nota / pelanggan..."
              className="w-full rounded-md border border-border bg-surface py-2 pl-9 pr-3 text-sm"
            />
          </div>
          {isAdmin && (
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as "all" | "today")}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
            >
              <option value="all">Semua Tanggal</option>
              <option value="today">Hari Ini</option>
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm"
          >
            <option value="all">Semua</option>
            <option value="paid">Lunas</option>
            <option value="pending_payment">Menunggu Bayar</option>
          </select>
        </div>
      </div>

      {/* Mobile Card List (Tanpa geser samping di HP) */}
      <div className="space-y-2.5 md:hidden">
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-text-muted">
            Belum ada transaksi sesuai filter.
          </div>
        ) : (
          filtered.map((tx) => (
            <div
              key={tx.id}
              className="space-y-2 rounded-lg border border-border bg-surface p-3.5 shadow-card"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-bold text-text">{tx.invoiceNo}</div>
                  <div className="truncate text-xs text-text-muted">
                    {new Date(tx.createdAt).toLocaleString("id-ID", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}{" "}
                    | {tx.cashierName}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {statusBadge(tx.status)}
                  {!tx.synced && (
                    <span className="rounded-pill bg-slate-100 px-2 py-0.5 text-[10px] text-text-muted">
                      Lokal
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                <div className="text-text-muted">
                  <div>{tx.customerName}</div>
                  <div className="font-mono uppercase">{tx.paymentMethod}</div>
                </div>
                <div className="font-mono text-base font-bold text-accent">
                  {formatRupiah(tx.totalIdr)}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {tx.status === "pending_payment" && (
                  <button
                    type="button"
                    onClick={() => setMidtransState(getStoredMidtransState(tx))}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-accent py-2 text-xs font-semibold text-on-accent"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Tampilkan QRIS</span>
                  </button>
                )}
                {tx.status === "pending_payment" && isDemoMode && (
                  <button
                    type="button"
                    onClick={() => simulateMidtransSettled(tx.id)}
                    className="flex-1 rounded-md bg-success py-2 text-xs font-semibold text-white"
                  >
                    Lunaskan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedTx(tx)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2 text-xs font-semibold text-text"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak Struk</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(tx)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-2 text-xs font-semibold text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-lg border border-border bg-surface shadow-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-bg text-xs uppercase text-text-muted">
              <tr>
                <th className="px-4 py-3">Nota & Waktu</th>
                <th className="px-4 py-3">Pelanggan</th>
                <th className="px-4 py-3">Metode</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-text-muted">
                    Belum ada transaksi sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-bg/50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-text">{tx.invoiceNo}</div>
                      <div className="text-xs text-text-muted">
                        {new Date(tx.createdAt).toLocaleString("id-ID", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}{" "}
                        | {tx.cashierName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text">{tx.customerName}</td>
                    <td className="px-4 py-3 font-mono text-xs uppercase text-text-muted">
                      {tx.paymentMethod}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-text">
                      {formatRupiah(tx.totalIdr)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {statusBadge(tx.status)}
                        {!tx.synced && (
                          <span className="rounded-pill bg-slate-100 px-2 py-0.5 text-[10px] text-text-muted">
                            Lokal
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {tx.status === "pending_payment" && (
                          <button
                            type="button"
                            onClick={() => setMidtransState(getStoredMidtransState(tx))}
                            className="inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-on-accent"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>QRIS</span>
                          </button>
                        )}
                        {tx.status === "pending_payment" && isDemoMode && (
                          <button
                            type="button"
                            onClick={() => simulateMidtransSettled(tx.id)}
                            className="rounded-md bg-success px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            Lunaskan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedTx(tx)}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-text hover:border-accent"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Struk</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-surface p-5 shadow-pop">
            <div className="mb-2 flex items-center gap-2 text-base font-bold text-danger">
              <Trash2 className="h-5 w-5" />
              <span>Hapus Transaksi {deleteTarget.invoiceNo}?</span>
            </div>
            <p className="mb-3 text-xs text-text-muted">
              {shouldRestoreStockOnDelete(deleteTarget.status)
                ? "Transaksi akan dihapus dari riwayat dan stok barang di bawah ini akan dikembalikan otomatis:"
                : deleteTarget.status === "pending_payment"
                  ? "Transaksi belum lunas ini akan dihapus dari riwayat (stok tidak berubah karena belum terpotong)."
                  : "Transaksi yang sudah dibatalkan ini akan dihapus dari riwayat (stok tidak berubah)."}
            </p>
            <div className="mb-4 max-h-40 space-y-1.5 overflow-y-auto rounded-md border border-border bg-bg p-3 text-xs">
              <div className="flex justify-between font-semibold text-text">
                <span>Total Transaksi</span>
                <span className="font-mono text-accent">{formatRupiah(deleteTarget.totalIdr)}</span>
              </div>
              {deleteTarget.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="flex justify-between text-text-muted">
                  <span className="truncate pr-2">
                    {item.productName} ({formatQty(item.qty)} {item.unitName})
                  </span>
                  {shouldRestoreStockOnDelete(deleteTarget.status) && (
                    <span className="shrink-0 font-mono font-semibold text-success">
                      +{formatQty(item.baseQtyDeducted || item.qty * (item.conversionQty || 1))}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  if (!(await confirmActionPin(`Hapus transaksi ${deleteTarget.invoiceNo}`))) return;
                  setDeleting(true);
                  await deleteTransaction(deleteTarget.id);
                  setDeleting(false);
                  setDeleteTarget(null);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-danger py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>{deleting ? "Menghapus..." : "Ya, Hapus Transaksi"}</span>
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-border px-4 py-2.5 text-sm disabled:opacity-50"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTx && (
        <Suspense fallback={null}>
          <ReceiptModal transaction={selectedTx} onClose={() => setSelectedTx(null)} />
        </Suspense>
      )}

      {midtransState && (
        <Suspense fallback={null}>
          <MidtransModal
            state={midtransState}
            onClose={() => setMidtransState(null)}
            onPaidSuccess={(tx) => {
              setMidtransState(null);
              setSelectedTx(tx);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
