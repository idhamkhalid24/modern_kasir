import type { CartItem, PricingMode, Product, Promo, Transaction } from "../types/pos";

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount || 0);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}Rp ${Math.abs(rounded).toLocaleString("id-ID")}`;
}

/** Extract non-negative integer value from a Rupiah text input (e.g. "Rp 50.000" -> 50000). */
export function parseRupiahDigits(raw: string): number {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

/** Format raw digit/Rupiah input into "Rp 50.000" or "" when empty/zero. */
export function formatRupiahInput(raw: string | number): string {
  const numeric = typeof raw === "number" ? Math.round(raw) : parseRupiahDigits(raw);
  if (!Number.isFinite(numeric) || numeric <= 0) return "";
  return formatRupiah(numeric);
}

export function formatQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/\.?0+$/, "");
}

export function generateInvoiceNo(prefix = "INV"): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface BarcodeLookupMatch {
  product: Product;
  unitId: string | "base";
}

export function findProductByBarcode(
  products: Product[],
  rawBarcode: string,
): BarcodeLookupMatch | null {
  const code = rawBarcode.trim();
  if (!code) return null;

  for (const product of products) {
    if (!product.isActive) continue;
    if (product.barcode === code || product.sku.toLowerCase() === code.toLowerCase()) {
      return { product, unitId: "base" };
    }
    for (const unit of product.units) {
      if (unit.barcode && unit.barcode === code) {
        return { product, unitId: unit.id };
      }
    }
  }
  return null;
}

export function buildCartLine(
  product: Product,
  unitId: string | "base",
  qty: number,
  options?: { discountIdr?: number; customUnitPriceIdr?: number; existingLineId?: string },
): CartItem {
  const safeQty = Math.max(0.01, qty);
  const selectedUnit =
    unitId !== "base" ? product.units.find((u) => u.id === unitId) : undefined;

  const conversionQty = selectedUnit ? selectedUnit.conversionQty : 1;
  const unitName = selectedUnit ? selectedUnit.unitName : product.baseUnit;
  const regularUnitPrice = selectedUnit ? selectedUnit.sellPriceIdr : product.sellPriceIdr;

  let unitPriceIdr = regularUnitPrice;
  let appliedTierLabel: string | undefined;
  let isCustomPrice = false;

  if (options?.customUnitPriceIdr !== undefined && options.customUnitPriceIdr >= 0) {
    unitPriceIdr = Math.round(options.customUnitPriceIdr);
    isCustomPrice = true;
    appliedTierLabel = "Harga Tawar";
  } else if (!selectedUnit && product.wholesaleTiers.length > 0) {
    const sortedTiers = [...product.wholesaleTiers].sort((a, b) => b.minQty - a.minQty);
    const matchedTier = sortedTiers.find((t) => safeQty >= t.minQty);
    if (matchedTier) {
      unitPriceIdr = matchedTier.unitPriceIdr;
      appliedTierLabel = matchedTier.label || `Grosir ${matchedTier.minQty}+`;
    }
  }

  const discountIdr = Math.max(0, Math.round(options?.discountIdr || 0));
  const grossSubtotal = Math.round(unitPriceIdr * safeQty);
  const subtotalIdr = Math.max(0, grossSubtotal - discountIdr);
  const savingsPerUnitIdr = Math.max(0, regularUnitPrice - unitPriceIdr);

  return {
    lineId: options?.existingLineId || `${product.id}::${selectedUnit ? selectedUnit.id : "base"}`,
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    unitId: selectedUnit ? selectedUnit.id : "base",
    unitName,
    conversionQty,
    qty: safeQty,
    baseSellPriceIdr: regularUnitPrice,
    unitPriceIdr,
    costPriceIdr: Math.round(product.costPriceIdr * conversionQty),
    discountIdr,
    subtotalIdr,
    appliedTierLabel,
    savingsPerUnitIdr,
    isCustomPrice,
  };
}

export interface CartTotals {
  subtotalIdr: number;
  promoDiscountIdr: number;
  manualDiscountIdr: number;
  totalDiscountIdr: number;
  taxIdr: number;
  totalIdr: number;
  totalSavingsIdr: number;
  itemCount: number;
}

function buildTotalsFromSubtotal(
  subtotalIdr: number,
  taxRateBps: number,
  manualDiscountIdr = 0,
  promo?: Promo | null,
  totalSavingsIdr = 0,
  itemCount = 0,
): CartTotals {
  const safeSubtotal = Math.max(0, Math.round(subtotalIdr || 0));
  let promoDiscountIdr = 0;
  if (promo && promo.active && safeSubtotal >= promo.minPurchaseIdr) {
    if (promo.discountType === "percent") {
      promoDiscountIdr = Math.round((safeSubtotal * promo.discountValue) / 100);
    } else {
      promoDiscountIdr = promo.discountValue;
    }
  }

  const totalDiscountIdr = Math.min(safeSubtotal, Math.max(0, manualDiscountIdr) + promoDiscountIdr);
  const afterDiscount = Math.max(0, safeSubtotal - totalDiscountIdr);
  const taxIdr = taxRateBps > 0 ? Math.round((afterDiscount * taxRateBps) / 10000) : 0;
  const totalIdr = afterDiscount + taxIdr;

  return {
    subtotalIdr: safeSubtotal,
    promoDiscountIdr,
    manualDiscountIdr: Math.max(0, manualDiscountIdr),
    totalDiscountIdr,
    taxIdr,
    totalIdr,
    totalSavingsIdr,
    itemCount,
  };
}

export function calculateCartTotals(
  items: CartItem[],
  taxRateBps: number,
  manualDiscountIdr = 0,
  promo?: Promo | null,
): CartTotals {
  const subtotalIdr = items.reduce((sum, item) => sum + item.subtotalIdr, 0);
  const totalSavingsIdr = items.reduce(
    (sum, item) => sum + Math.round(item.savingsPerUnitIdr * item.qty),
    0,
  );
  const itemCount = items.reduce((sum, item) => sum + item.qty, 0);
  return buildTotalsFromSubtotal(subtotalIdr, taxRateBps, manualDiscountIdr, promo, totalSavingsIdr, itemCount);
}

export function computeNegotiatedCheckoutAmounts(
  dealSubtotalIdr: number,
  taxRateBps: number,
  manualDiscountIdr = 0,
  promo?: Promo | null,
  itemCount = 0,
): CartTotals {
  return buildTotalsFromSubtotal(dealSubtotalIdr, taxRateBps, manualDiscountIdr, promo, 0, itemCount);
}

export function calculateBaseStockDeduction(qty: number, conversionQty: number): number {
  return Math.round(qty * conversionQty * 1000) / 1000;
}

export function normalizeCartForPricingMode(
  cart: CartItem[],
  products: Product[],
  pricingMode: PricingMode,
): CartItem[] {
  if (pricingMode !== "fixed") return cart;
  let changed = false;
  const next = cart.map((item) => {
    if (!item.isCustomPrice) return item;
    const product = products.find((p) => p.id === item.productId);
    if (!product) return item;
    changed = true;
    return buildCartLine(product, item.unitId, item.qty, {
      discountIdr: item.discountIdr,
      existingLineId: item.lineId,
    });
  });
  return changed ? next : cart;
}

export interface RankedProduct {
  product: Product;
  soldQty: number;
  isBestSeller: boolean;
}

export function sortProductsByBestSeller(
  products: Product[],
  transactions: Transaction[],
): RankedProduct[] {
  const soldById = new Map<string, number>();
  const soldByName = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.status !== "paid") continue;
    for (const item of tx.items) {
      const qty = item.baseQtyDeducted > 0 ? item.baseQtyDeducted : item.qty;
      if (qty <= 0) continue;
      if (item.productId) {
        soldById.set(item.productId, (soldById.get(item.productId) || 0) + qty);
      } else if (item.productName) {
        const key = item.productName.trim().toLowerCase();
        soldByName.set(key, (soldByName.get(key) || 0) + qty);
      }
    }
  }

  const withSales = products.map((product, originalIndex) => {
    const byId = soldById.get(product.id) || 0;
    const byName = soldByName.get(product.name.trim().toLowerCase()) || 0;
    return {
      product,
      soldQty: Math.round((byId + byName) * 1000) / 1000,
      originalIndex,
    };
  });

  withSales.sort((a, b) => {
    if (b.soldQty !== a.soldQty) return b.soldQty - a.soldQty;
    return a.originalIndex - b.originalIndex;
  });

  const starSlots = Math.min(3, Math.max(1, Math.ceil(withSales.length / 3)));
  return withSales.map((entry, idx) => ({
    product: entry.product,
    soldQty: entry.soldQty,
    isBestSeller: entry.soldQty > 0 && idx < starSlots,
  }));
}
