import { describe, expect, it } from "vitest";
import type { Customer, Product, Shift, Transaction } from "../types/pos";
import {
  applyCustomerRollback,
  applyShiftRollback,
  applyStockRestoreForDeletedTx,
  shouldRestoreStockOnDelete,
} from "../utils/transactionRollback";

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "prod-1",
    outletId: "out-1",
    categoryId: "cat-1",
    sku: "SKU-1",
    barcode: "8991",
    name: "Mie Instan",
    baseUnit: "Pcs",
    costPriceIdr: 2500,
    sellPriceIdr: 3000,
    stockQty: 10,
    minStock: 5,
    isActive: true,
    units: [],
    wholesaleTiers: [],
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx-1",
    clientTxId: "ctx-1",
    outletId: "out-1",
    shiftId: "shift-1",
    cashierName: "Budi",
    customerId: "cust-1",
    customerName: "Siti",
    invoiceNo: "INV-001",
    status: "paid",
    subtotalIdr: 120000,
    discountIdr: 0,
    taxIdr: 0,
    totalIdr: 120000,
    paymentMethod: "split",
    items: [
      {
        productId: "prod-1",
        productName: "Mie Instan",
        sku: "SKU-1",
        unitName: "Dus",
        conversionQty: 40,
        qty: 1,
        baseQtyDeducted: 40,
        unitPriceIdr: 100000,
        costPriceIdr: 90000,
        discountIdr: 0,
        subtotalIdr: 100000,
        isCustomPrice: false,
      },
      {
        productId: "prod-1",
        productName: "Mie Instan",
        sku: "SKU-1",
        unitName: "Pcs",
        conversionQty: 1,
        qty: 5,
        baseQtyDeducted: 5,
        unitPriceIdr: 4000,
        costPriceIdr: 2500,
        discountIdr: 0,
        subtotalIdr: 20000,
        isCustomPrice: false,
      },
    ],
    payments: [
      { provider: "cash", amountIdr: 70000, paidIdr: 70000, changeIdr: 0, status: "settled" },
      { provider: "transfer", amountIdr: 50000, paidIdr: 50000, changeIdr: 0, status: "settled" },
    ],
    notes: "",
    createdAt: "2026-12-11T00:00:00.000Z",
    synced: true,
    ...overrides,
  };
}

describe("Transaction Delete Stock & Rollback", () => {
  it("restores aggregated multi-unit stock and logs movement on paid transactions", () => {
    let seq = 0;
    const products = [makeProduct({ id: "prod-1", stockQty: 10 }), makeProduct({ id: "prod-2", stockQty: 25 })];
    const tx = makeTx({ status: "paid" });

    const { nextProducts, movements, restoredByProduct } = applyStockRestoreForDeletedTx(
      products,
      tx,
      "Kasir Ani",
      () => `mov-${++seq}`,
      "2026-12-11T04:00:00.000Z",
    );

    expect(restoredByProduct).toEqual({ "prod-1": 45 });
    expect(nextProducts[0].stockQty).toBe(55);
    expect(nextProducts[1].stockQty).toBe(25);
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      productId: "prod-1",
      refType: "void",
      qtyDelta: 45,
      stockBefore: 10,
      stockAfter: 55,
      createdBy: "Kasir Ani",
    });
  });

  it("does not double-restore stock for already voided, refunded, or pending_payment transactions", () => {
    expect(shouldRestoreStockOnDelete("paid")).toBe(true);
    expect(shouldRestoreStockOnDelete("void_requested")).toBe(true);
    expect(shouldRestoreStockOnDelete("voided")).toBe(false);
    expect(shouldRestoreStockOnDelete("refunded")).toBe(false);
    expect(shouldRestoreStockOnDelete("pending_payment")).toBe(false);

    const products = [makeProduct({ id: "prod-1", stockQty: 10 })];
    for (const status of ["voided", "refunded", "pending_payment"] as const) {
      const { nextProducts, movements } = applyStockRestoreForDeletedTx(
        products,
        makeTx({ status }),
        "Owner",
        () => "mov-1",
      );
      expect(nextProducts[0].stockQty).toBe(10);
      expect(movements).toHaveLength(0);
    }
  });

  it("rolls back shift sales and customer points safely without going negative", () => {
    const shift: Shift = {
      id: "shift-1",
      outletId: "out-1",
      cashierName: "Budi",
      openedAt: "2026-12-11T00:00:00.000Z",
      openingCashIdr: 200000,
      expectedCashIdr: 270000,
      cashSalesIdr: 70000,
      nonCashSalesIdr: 20000,
      pettyCashInIdr: 0,
      pettyCashOutIdr: 0,
      discrepancyIdr: 0,
      status: "open",
      notes: "",
    };
    const customer: Customer = {
      id: "cust-1",
      outletId: "out-1",
      name: "Siti",
      phone: "",
      email: "",
      memberTier: "regular",
      points: 15,
      totalSpentIdr: 120000,
      notes: "",
    };

    const tx = makeTx();
    const rolledShift = applyShiftRollback(shift, tx);
    const rolledCustomer = applyCustomerRollback(customer, tx);

    expect(rolledShift.cashSalesIdr).toBe(0);
    expect(rolledShift.expectedCashIdr).toBe(200000);
    expect(rolledShift.nonCashSalesIdr).toBe(0);
    expect(rolledCustomer.totalSpentIdr).toBe(0);
    expect(rolledCustomer.points).toBe(3);
  });
});
