import { describe, expect, it } from "vitest";
import type { Employee, Transaction } from "../types/pos";
import {
  getVisibleTransactionsForUser,
  isSameLocalCalendarDay,
  isTransactionOwnedByEmployee,
} from "../utils/transactionFilters";

const TODAY = new Date(2026, 11, 11, 11, 30, 0); // 11 Dec 2026 local
const TODAY_ISO = new Date(2026, 11, 11, 9, 15, 0).toISOString();
const YESTERDAY_ISO = new Date(2026, 11, 10, 16, 45, 0).toISOString();

const ownerUser: Employee = {
  id: "emp-owner",
  outletId: "out-1",
  fullName: "Idham (Owner)",
  email: "owner@toko.com",
  phone: "",
  role: "owner",
  pinCode: "1234",
  commissionBps: 0,
  isActive: true,
};

const managerUser: Employee = {
  ...ownerUser,
  id: "emp-mgr",
  fullName: "Rina (Manager)",
  role: "manager",
};

const cashierAni: Employee = {
  ...ownerUser,
  id: "emp-ani",
  fullName: "Ani Kasir",
  role: "cashier",
};

function makeTx(id: string, cashierId: string | undefined, cashierName: string, createdAt: string): Transaction {
  return {
    id,
    clientTxId: `ctx-${id}`,
    outletId: "out-1",
    cashierId,
    cashierName,
    customerName: "Umum",
    invoiceNo: `INV-${id}`,
    status: "paid",
    subtotalIdr: 10000,
    discountIdr: 0,
    taxIdr: 0,
    totalIdr: 10000,
    paymentMethod: "cash",
    items: [],
    payments: [],
    notes: "",
    createdAt,
    synced: true,
  };
}

describe("Transaction History Role & Date Visibility", () => {
  const txs: Transaction[] = [
    makeTx("1", "emp-ani", "Ani Kasir", TODAY_ISO),
    makeTx("2", undefined, "Ani Kasir", TODAY_ISO), // matches by name when cashier_id is null
    makeTx("3", "emp-ani", "Ani Kasir", YESTERDAY_ISO), // yesterday own tx -> hidden for cashier
    makeTx("4", "emp-budi", "Budi Kasir", TODAY_ISO), // today other cashier -> hidden for Ani
    makeTx("5", "emp-owner", "Idham (Owner)", YESTERDAY_ISO),
  ];

  it("checks same local calendar day accurately", () => {
    expect(isSameLocalCalendarDay(TODAY_ISO, TODAY)).toBe(true);
    expect(isSameLocalCalendarDay(YESTERDAY_ISO, TODAY)).toBe(false);
    expect(isSameLocalCalendarDay("invalid-date", TODAY)).toBe(false);
  });

  it("matches employee ownership by cashierId or normalized cashierName", () => {
    expect(isTransactionOwnedByEmployee(txs[0], cashierAni)).toBe(true);
    expect(isTransactionOwnedByEmployee(txs[1], cashierAni)).toBe(true);
    expect(isTransactionOwnedByEmployee(txs[3], cashierAni)).toBe(false);
  });

  it("restricts non-admin employees to only their own transactions from today", () => {
    const visibleForAni = getVisibleTransactionsForUser(txs, cashierAni, TODAY);
    expect(visibleForAni.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("allows owner and manager admins to see all transactions from past and today", () => {
    expect(getVisibleTransactionsForUser(txs, ownerUser, TODAY).map((t) => t.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
    expect(getVisibleTransactionsForUser(txs, managerUser, TODAY).map((t) => t.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
  });
});
