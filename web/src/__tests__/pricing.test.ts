import { describe, expect, it } from "vitest";
import { DEMO_PRODUCTS, DEMO_PROMOS } from "../data/demoData";
import {
  buildCartLine,
  calculateBaseStockDeduction,
  calculateCartTotals,
  computeNegotiatedCheckoutAmounts,
  findProductByBarcode,
  formatRupiahInput,
  normalizeCartForPricingMode,
  parseRupiahDigits,
  sortProductsByBestSeller,
} from "../utils/pricing";
import type { Transaction } from "../types/pos";

describe("Retail POS Pricing, Multi-Unit & Barcode Engine", () => {
  it("finds base product and multi-unit by barcode", () => {
    const baseMatch = findProductByBarcode(DEMO_PRODUCTS, "8992775001015");
    expect(baseMatch).not.toBeNull();
    expect(baseMatch?.unitId).toBe("base");

    const dusMatch = findProductByBarcode(DEMO_PRODUCTS, "8992775001024");
    expect(dusMatch).not.toBeNull();
    expect(dusMatch?.unitId).toBe("unit-1b");
  });

  it("applies highest qualifying wholesale tier automatically", () => {
    const aqua = DEMO_PRODUCTS[0];
    const line1 = buildCartLine(aqua, "base", 3);
    expect(line1.unitPriceIdr).toBe(3500);
    expect(line1.appliedTierLabel).toBeUndefined();

    const line6 = buildCartLine(aqua, "base", 6);
    expect(line6.unitPriceIdr).toBe(3200);
    expect(line6.appliedTierLabel).toBe("Grosir 6+");
    expect(line6.savingsPerUnitIdr).toBe(300);

    const line15 = buildCartLine(aqua, "base", 15);
    expect(line15.unitPriceIdr).toBe(3000);
    expect(line15.appliedTierLabel).toBe("Grosir 12+");
    expect(line15.subtotalIdr).toBe(45000);
  });

  it("computes multi-unit stock deduction and promo + tax totals", () => {
    const aqua = DEMO_PRODUCTS[0];
    const dusLine = buildCartLine(aqua, "unit-1b", 2); // 2 Dus x 74.000 = 148.000
    expect(dusLine.conversionQty).toBe(24);
    expect(calculateBaseStockDeduction(dusLine.qty, dusLine.conversionQty)).toBe(48);

    const promo10 = DEMO_PROMOS[0]; // HEMAT10 (10% min 100k)
    const totals = calculateCartTotals([dusLine], 1100, 3000, promo10); // 11% tax, 3000 manual disc
    // subtotal = 148000, promo = 14800, manual = 3000 -> totalDiscount = 17800
    // afterDiscount = 130200 -> tax 11% = 14322 -> total = 144522
    expect(totals.subtotalIdr).toBe(148000);
    expect(totals.promoDiscountIdr).toBe(14800);
    expect(totals.totalDiscountIdr).toBe(17800);
    expect(totals.taxIdr).toBe(14322);
    expect(totals.totalIdr).toBe(144522);
  });

  it("supports custom negotiated unit price", () => {
    const indomie = DEMO_PRODUCTS[1];
    const negoLine = buildCartLine(indomie, "base", 5, { customUnitPriceIdr: 3000 });
    expect(negoLine.isCustomPrice).toBe(true);
    expect(negoLine.unitPriceIdr).toBe(3000);
    expect(negoLine.subtotalIdr).toBe(15000);
  });

  it("resets custom negotiated prices back to catalog/wholesale prices when switched to fixed mode", () => {
    const aqua = DEMO_PRODUCTS[0]; // sellPriceIdr: 3500, Grosir 6+: 3200
    const negoLine = buildCartLine(aqua, "base", 6, { customUnitPriceIdr: 2900 });
    expect(negoLine.isCustomPrice).toBe(true);
    expect(negoLine.unitPriceIdr).toBe(2900);

    const keptInNegotiable = normalizeCartForPricingMode([negoLine], DEMO_PRODUCTS, "negotiable");
    expect(keptInNegotiable[0].isCustomPrice).toBe(true);
    expect(keptInNegotiable[0].unitPriceIdr).toBe(2900);

    const normalizedInFixed = normalizeCartForPricingMode([negoLine], DEMO_PRODUCTS, "fixed");
    expect(normalizedInFixed[0].isCustomPrice).toBe(false);
    expect(normalizedInFixed[0].unitPriceIdr).toBe(3200);
    expect(normalizedInFixed[0].appliedTierLabel).toBe("Grosir 6+");
  });

  it("computes lump-sum negotiated checkout totals with optional manual discount", () => {
    const totals = computeNegotiatedCheckoutAmounts(100000, 0, 10000, null, 2);
    expect(totals.subtotalIdr).toBe(100000);
    expect(totals.totalDiscountIdr).toBe(10000);
    expect(totals.totalIdr).toBe(90000);
    expect(totals.itemCount).toBe(2);
  });

  it("places best-selling products at the top with star badge and ignores voided sales", () => {
    const sampleTxs: Transaction[] = [
      {
        id: "tx-a",
        clientTxId: "c-a",
        outletId: DEMO_PRODUCTS[0].outletId,
        cashierName: "Kasir",
        customerName: "Umum",
        invoiceNo: "INV-1",
        status: "paid",
        subtotalIdr: 50000,
        discountIdr: 0,
        taxIdr: 0,
        totalIdr: 50000,
        paymentMethod: "cash",
        items: [
          {
            productId: DEMO_PRODUCTS[2].id,
            productName: DEMO_PRODUCTS[2].name,
            sku: DEMO_PRODUCTS[2].sku,
            unitName: "Pcs",
            conversionQty: 1,
            qty: 12,
            baseQtyDeducted: 12,
            unitPriceIdr: 0,
            costPriceIdr: 0,
            discountIdr: 0,
            subtotalIdr: 0,
            isCustomPrice: true,
          },
        ],
        payments: [],
        notes: "",
        createdAt: "2026-12-11T00:00:00Z",
        synced: true,
      },
      {
        id: "tx-b",
        clientTxId: "c-b",
        outletId: DEMO_PRODUCTS[0].outletId,
        cashierName: "Kasir",
        customerName: "Umum",
        invoiceNo: "INV-2",
        status: "voided",
        subtotalIdr: 99000,
        discountIdr: 0,
        taxIdr: 0,
        totalIdr: 99000,
        paymentMethod: "cash",
        items: [
          {
            productId: DEMO_PRODUCTS[1].id,
            productName: DEMO_PRODUCTS[1].name,
            sku: DEMO_PRODUCTS[1].sku,
            unitName: "Pcs",
            conversionQty: 1,
            qty: 99,
            baseQtyDeducted: 99,
            unitPriceIdr: 0,
            costPriceIdr: 0,
            discountIdr: 0,
            subtotalIdr: 0,
            isCustomPrice: true,
          },
        ],
        payments: [],
        notes: "",
        createdAt: "2026-12-11T00:00:00Z",
        synced: true,
      },
    ];

    const ranked = sortProductsByBestSeller(DEMO_PRODUCTS, sampleTxs);
    expect(ranked[0].product.id).toBe(DEMO_PRODUCTS[2].id);
    expect(ranked[0].soldQty).toBe(12);
    expect(ranked[0].isBestSeller).toBe(true);
    expect(ranked.find((r) => r.product.id === DEMO_PRODUCTS[1].id)?.soldQty).toBe(0);
    expect(ranked.find((r) => r.product.id === DEMO_PRODUCTS[1].id)?.isBestSeller).toBe(false);
  });

  it("parses and formats live Rupiah input strings cleanly", () => {
    expect(parseRupiahDigits("Rp 50.000")).toBe(50000);
    expect(parseRupiahDigits("abc")).toBe(0);
    expect(formatRupiahInput("50000")).toBe("Rp 50.000");
    expect(formatRupiahInput("Rp 125.500abc")).toBe("Rp 125.500");
    expect(formatRupiahInput("")).toBe("");
    expect(formatRupiahInput(0)).toBe("");
  });
});
