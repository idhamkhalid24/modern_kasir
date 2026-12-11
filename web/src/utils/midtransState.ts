import type { Transaction } from "../types/pos";

export interface MidtransModalState {
  transaction: Transaction;
  orderId?: string;
  qrisUrl?: string;
  redirectUrl?: string;
  error?: string;
}

/** Ambil data QRIS/Snap yang tersimpan di transaksi (untuk ditampilkan ulang dari Riwayat). */
export function getStoredMidtransState(tx: Transaction): MidtransModalState {
  const payment = tx.payments.find(
    (p) => p.provider === "midtrans_qris" || p.provider === "midtrans_snap",
  );
  return {
    transaction: tx,
    orderId: payment?.midtransOrderId,
    qrisUrl: payment?.midtransQrisUrl,
    redirectUrl: payment?.midtransRedirectUrl,
  };
}
