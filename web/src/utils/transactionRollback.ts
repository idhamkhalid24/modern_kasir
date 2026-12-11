import type { Customer, Product, Shift, StockMovement, Transaction, TransactionItem } from "../types/pos";
import { calculateBaseStockDeduction } from "./pricing";

export function shouldRestoreStockOnDelete(status: Transaction["status"]): boolean {
  return status === "paid" || status === "void_requested";
}

export function getItemBaseDeducted(item: Pick<TransactionItem, "qty" | "conversionQty" | "baseQtyDeducted">): number {
  if (item.baseQtyDeducted > 0) return item.baseQtyDeducted;
  return calculateBaseStockDeduction(item.qty, item.conversionQty || 1);
}

export function aggregateRestoredStockByProduct(items: TransactionItem[]): Record<string, number> {
  const byProduct: Record<string, number> = {};
  for (const item of items) {
    if (!item.productId) continue;
    const qty = getItemBaseDeducted(item);
    if (qty <= 0) continue;
    byProduct[item.productId] = Math.round(((byProduct[item.productId] || 0) + qty) * 1000) / 1000;
  }
  return byProduct;
}

export function applyStockRestoreForDeletedTx(
  products: Product[],
  tx: Transaction,
  actorName: string,
  makeId: () => string,
  nowIso: string = new Date().toISOString(),
): {
  nextProducts: Product[];
  movements: StockMovement[];
  restoredByProduct: Record<string, number>;
} {
  if (!shouldRestoreStockOnDelete(tx.status)) {
    return { nextProducts: products, movements: [], restoredByProduct: {} };
  }

  const restoredByProduct = aggregateRestoredStockByProduct(tx.items);
  const movements: StockMovement[] = [];

  const nextProducts = products.map((product) => {
    const restoreQty = restoredByProduct[product.id];
    if (!restoreQty || restoreQty <= 0) return product;
    const stockBefore = product.stockQty;
    const stockAfter = Math.round((stockBefore + restoreQty) * 1000) / 1000;
    movements.push({
      id: makeId(),
      productId: product.id,
      productName: product.name,
      refType: "void",
      qtyDelta: restoreQty,
      stockBefore,
      stockAfter,
      note: `Hapus transaksi ${tx.invoiceNo}`,
      createdBy: actorName,
      createdAt: nowIso,
    });
    return { ...product, stockQty: stockAfter };
  });

  return { nextProducts, movements, restoredByProduct };
}

export function computeShiftAndCustomerRollback(tx: Transaction): {
  cashRollbackIdr: number;
  nonCashRollbackIdr: number;
  spentRollbackIdr: number;
  pointsRollback: number;
} {
  if (!shouldRestoreStockOnDelete(tx.status)) {
    return {
      cashRollbackIdr: 0,
      nonCashRollbackIdr: 0,
      spentRollbackIdr: 0,
      pointsRollback: 0,
    };
  }

  let cashRollbackIdr = 0;
  let nonCashRollbackIdr = 0;
  if (tx.payments.length > 0) {
    for (const p of tx.payments) {
      if (p.provider === "cash") {
        cashRollbackIdr += p.amountIdr;
      } else {
        nonCashRollbackIdr += p.amountIdr;
      }
    }
  } else if (tx.paymentMethod === "cash") {
    cashRollbackIdr = tx.totalIdr;
  } else {
    nonCashRollbackIdr = tx.totalIdr;
  }

  return {
    cashRollbackIdr,
    nonCashRollbackIdr,
    spentRollbackIdr: tx.totalIdr,
    pointsRollback: Math.floor(tx.totalIdr / 10000),
  };
}

export function applyShiftRollback(shift: Shift, tx: Transaction): Shift {
  if (!tx.shiftId || shift.id !== tx.shiftId) return shift;
  const { cashRollbackIdr, nonCashRollbackIdr } = computeShiftAndCustomerRollback(tx);
  if (cashRollbackIdr === 0 && nonCashRollbackIdr === 0) return shift;

  return {
    ...shift,
    cashSalesIdr: Math.max(0, shift.cashSalesIdr - cashRollbackIdr),
    nonCashSalesIdr: Math.max(0, shift.nonCashSalesIdr - nonCashRollbackIdr),
    expectedCashIdr: Math.max(0, shift.expectedCashIdr - cashRollbackIdr),
  };
}

export function applyCustomerRollback(customer: Customer, tx: Transaction): Customer {
  if (!tx.customerId || customer.id !== tx.customerId) return customer;
  const { spentRollbackIdr, pointsRollback } = computeShiftAndCustomerRollback(tx);
  if (spentRollbackIdr === 0 && pointsRollback === 0) return customer;

  return {
    ...customer,
    totalSpentIdr: Math.max(0, customer.totalSpentIdr - spentRollbackIdr),
    points: Math.max(0, customer.points - pointsRollback),
  };
}
