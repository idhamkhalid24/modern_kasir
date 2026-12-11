import { describe, expect, it } from "vitest";
import type { Transaction } from "../types/pos";
import { getStoredMidtransState } from "../utils/midtransState";

const baseTx: Transaction = {
  id: "tx-1",
  clientTxId: "c-1",
  outletId: "o-1",
  cashierName: "reva",
  customerName: "Umum",
  invoiceNo: "INV-1",
  status: "pending_payment",
  subtotalIdr: 50000,
  discountIdr: 0,
  taxIdr: 0,
  totalIdr: 50000,
  paymentMethod: "midtrans_qris",
  items: [],
  payments: [],
  notes: "",
  createdAt: "2026-12-11T00:00:00Z",
  synced: true,
};

describe("Midtrans QRIS redisplay from Riwayat", () => {
  it("reads stored QRIS url & order id from the Midtrans payment entry", () => {
    const state = getStoredMidtransState({
      ...baseTx,
      payments: [
        {
          provider: "midtrans_qris",
          amountIdr: 50000,
          paidIdr: 50000,
          changeIdr: 0,
          status: "pending",
          midtransOrderId: "INV-1-123",
          midtransQrisUrl: "https://api.sandbox.midtrans.com/qr.png",
        },
      ],
    });
    expect(state.orderId).toBe("INV-1-123");
    expect(state.qrisUrl).toBe("https://api.sandbox.midtrans.com/qr.png");
    expect(state.transaction.id).toBe("tx-1");
  });

  it("returns empty links when QRIS was never created", () => {
    const state = getStoredMidtransState(baseTx);
    expect(state.qrisUrl).toBeUndefined();
    expect(state.redirectUrl).toBeUndefined();
  });
});
