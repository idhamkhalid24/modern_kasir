import { CheckCircle2, ExternalLink, QrCode, X } from "lucide-react";
import { usePos } from "../context/PosContext";
import type { Transaction } from "../types/pos";
import { formatRupiah } from "../utils/pricing";

export function MidtransModal({
  state,
  onClose,
  onPaidSuccess,
}: {
  state: {
    transaction: Transaction;
    orderId?: string;
    qrisUrl?: string;
    redirectUrl?: string;
    error?: string;
  } | null;
  onClose: () => void;
  onPaidSuccess: (tx: Transaction) => void;
}) {
  const { transactions, simulateMidtransSettled, isDemoMode } = usePos();
  if (!state) return null;

  const liveTx = transactions.find((t) => t.id === state.transaction.id) || state.transaction;
  const isPaid = liveTx.status === "paid";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-surface p-5 shadow-pop">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-text">
            <QrCode className="h-5 w-5 text-accent" />
            <span>Pembayaran Midtrans</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-text-muted hover:bg-bg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 rounded-md bg-bg p-3 text-center">
          <div className="text-xs text-text-muted">Nota {liveTx.invoiceNo}</div>
          <div className="text-2xl font-bold text-text">{formatRupiah(liveTx.totalIdr)}</div>
        </div>

        {isPaid ? (
          <div className="space-y-3 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
            <div className="text-base font-bold text-success">Pembayaran Diterima!</div>
            <button
              type="button"
              onClick={() => onPaidSuccess(liveTx)}
              className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent"
            >
              Lihat & Cetak Struk
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {state.qrisUrl ? (
              <div className="flex flex-col items-center">
                <img
                  src={state.qrisUrl}
                  alt="Kode QRIS Midtrans"
                  className="h-56 w-56 rounded-md border border-border bg-white p-2 object-contain"
                />
                <p className="mt-2 text-xs text-text-muted">
                  Minta pelanggan scan QRIS di atas. Status akan berubah otomatis saat lunas.
                </p>
              </div>
            ) : state.redirectUrl ? (
              <div className="space-y-2 text-center">
                <p className="text-sm text-text-muted">
                  Halaman Midtrans Snap siap dibuka untuk pembayaran QRIS, GoPay, VA, atau Kartu.
                </p>
                <a
                  href={state.redirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent"
                >
                  <span>Buka Halaman Pembayaran Midtrans</span>
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border-input bg-bg p-4 text-center">
                <QrCode className="mx-auto mb-2 h-24 w-24 text-accent opacity-80" />
                <div className="text-xs text-text-muted">
                  {state.error
                    ? `Catatan: ${state.error}`
                    : "Preview QRIS Midtrans (Isi Midtrans Server Key & Supabase untuk QRIS asli)."}
                </div>
              </div>
            )}

            {isDemoMode && (
              <button
                type="button"
                onClick={() => simulateMidtransSettled(liveTx.id)}
                className="w-full rounded-md bg-success py-2.5 text-sm font-semibold text-white"
              >
                Simulasikan Pembayaran Lunas (Demo)
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-md border border-border py-2 text-sm font-medium text-text-muted hover:bg-bg"
            >
              Tutup (Tetap Menunggu di Riwayat)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
