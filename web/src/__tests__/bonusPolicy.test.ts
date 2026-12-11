import { describe, expect, it } from "vitest";
import type { AttendanceRecord, Employee, ManualBonusRecord, Transaction } from "../types/pos";
import {
  buildEmployeeStatsSummary,
  calculateTransactionBonusIdr,
  DEFAULT_TRANSACTION_BONUS_PERCENT,
  resolveEmployeeBonusPercent,
} from "../utils/bonusPolicy";

const kasirBudi: Employee = {
  id: "emp-budi",
  outletId: "out-1",
  fullName: "Budi Kasir",
  email: "budi@toko.com",
  phone: "0812",
  role: "cashier",
  pinCode: "1111",
  commissionBps: 0, // uses global rate
  isActive: true,
};

const kasirSiti: Employee = {
  ...kasirBudi,
  id: "emp-siti",
  fullName: "Siti Kasir",
  email: "siti@toko.com",
  commissionBps: 250, // 2.5% override
};

function makeTx(
  id: string,
  emp: Employee,
  totalIdr: number,
  createdAt: string,
  overrides: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    clientTxId: `c-${id}`,
    outletId: "out-1",
    cashierId: emp.id,
    cashierName: emp.fullName,
    customerName: "Umum",
    invoiceNo: `INV-${id}`,
    status: "paid",
    subtotalIdr: totalIdr,
    discountIdr: 0,
    taxIdr: 0,
    totalIdr,
    paymentMethod: "cash",
    items: [],
    payments: [],
    notes: "",
    createdAt,
    synced: true,
    ...overrides,
  };
}

describe("Rocky_Hijab Employee Bonus Transaksi & Bonus Manual Policy", () => {
  it("uses global 1.5% when employee commissionBps is 0, or employee custom bps when set", () => {
    expect(DEFAULT_TRANSACTION_BONUS_PERCENT).toBe(1.5);
    expect(resolveEmployeeBonusPercent(kasirBudi, 1.5)).toBe(1.5);
    expect(resolveEmployeeBonusPercent(kasirBudi, 2)).toBe(2);
    expect(resolveEmployeeBonusPercent(kasirSiti, 1.5)).toBe(2.5);
  });

  it("calculates transaction bonus using snapshot rate first, excluding non-paid or bonusExempt", () => {
    const txPaid = makeTx("1", kasirBudi, 100000, "2026-12-11T09:00:00");
    expect(calculateTransactionBonusIdr(txPaid, kasirBudi, 1.5)).toBe(1500);

    const txSnap = makeTx("2", kasirBudi, 100000, "2026-12-11T09:00:00", { bonusRate: 0.03 });
    expect(calculateTransactionBonusIdr(txSnap, kasirBudi, 1.5)).toBe(3000);

    const txVoid = makeTx("3", kasirBudi, 100000, "2026-12-11T09:00:00", { status: "voided" });
    expect(calculateTransactionBonusIdr(txVoid, kasirBudi, 1.5)).toBe(0);

    const txExempt = makeTx("4", kasirBudi, 100000, "2026-12-11T09:00:00", { bonusExempt: true });
    expect(calculateTransactionBonusIdr(txExempt, kasirBudi, 1.5)).toBe(0);
  });

  it("aggregates monthly transaction bonus, manual add/subtract, and withdrawals into remaining bonus", () => {
    const transactions: Transaction[] = [
      makeTx("t1", kasirBudi, 200000, new Date(2026, 11, 10, 10, 0).toISOString()), // yesterday: +3.000
      makeTx("t2", kasirBudi, 100000, new Date(2026, 11, 11, 11, 0).toISOString()), // today: +1.500
      makeTx("t3", kasirSiti, 500000, new Date(2026, 11, 11, 11, 5).toISOString()), // other staff
    ];
    const attendances: AttendanceRecord[] = [
      {
        id: "a1",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        clockType: "in",
        locationLabel: "-6.786168, 106.780918",
        note: "",
        createdAt: new Date(2026, 11, 10, 8, 0).toISOString(),
      },
      {
        id: "a2",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        clockType: "in",
        locationLabel: "-6.786168, 106.780918",
        note: "",
        createdAt: new Date(2026, 11, 11, 8, 0).toISOString(),
      },
      {
        id: "a3",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        clockType: "in",
        locationLabel: "-6.786168, 106.780918",
        note: "dup same day",
        createdAt: new Date(2026, 11, 11, 9, 0).toISOString(),
      },
    ];
    const manualBonuses: ManualBonusRecord[] = [
      {
        id: "m1",
        outletId: "out-1",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        kind: "add",
        amountIdr: 25000,
        note: "Bonus rajin",
        dateKey: "2026-12-11",
        monthKey: "2026-12",
        createdBy: "Owner",
        createdAt: new Date(2026, 11, 11, 12, 0).toISOString(),
      },
      {
        id: "m2",
        outletId: "out-1",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        kind: "subtract",
        amountIdr: 5000,
        note: "Koreksi",
        dateKey: "2026-12-11",
        monthKey: "2026-12",
        createdBy: "Owner",
        createdAt: new Date(2026, 11, 11, 12, 5).toISOString(),
      },
      {
        id: "m3",
        outletId: "out-1",
        employeeId: kasirBudi.id,
        employeeName: kasirBudi.fullName,
        kind: "withdraw",
        amountIdr: 10000,
        note: "Ambil sebagian",
        dateKey: "2026-12-11",
        monthKey: "2026-12",
        createdBy: "Owner",
        createdAt: new Date(2026, 11, 11, 13, 0).toISOString(),
      },
    ];

    const summary = buildEmployeeStatsSummary({
      employee: kasirBudi,
      transactions,
      attendances,
      manualBonuses,
      globalBonusPercent: 1.5,
      monthKey: "2026-12",
      todayKey: "2026-12-11",
    });

    expect(summary.attendanceDaysMonth).toBe(2);
    expect(summary.attendedToday).toBe(true);
    expect(summary.todayTxCount).toBe(1);
    expect(summary.todaySalesIdr).toBe(100000);
    expect(summary.todayTxBonusIdr).toBe(1500);
    expect(summary.todayManualBonusNetIdr).toBe(20000);
    expect(summary.todayTotalBonusIdr).toBe(21500);
    expect(summary.monthTxCount).toBe(2);
    expect(summary.monthSalesIdr).toBe(300000);
    expect(summary.monthTxBonusIdr).toBe(4500);
    expect(summary.monthManualAddIdr).toBe(25000);
    expect(summary.monthManualSubtractIdr).toBe(5000);
    expect(summary.monthManualNetIdr).toBe(20000);
    expect(summary.monthTotalBonusIdr).toBe(24500);
    expect(summary.monthWithdrawnIdr).toBe(10000);
    expect(summary.monthRemainingBonusIdr).toBe(14500);
  });
});
