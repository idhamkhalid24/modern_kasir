import type {
  AttendanceRecord,
  Employee,
  ManualBonusRecord,
  Transaction,
} from "../types/pos";
import { doesRecordMatchEmployee, getLocalDateKey } from "./attendancePolicy";
import { isTransactionOwnedByEmployee } from "./transactionFilters";

/** Default bonus transaksi global sesuai referensi Rocky_Hijab (1.5% = 0.015). */
export const DEFAULT_TRANSACTION_BONUS_PERCENT = 1.5;

export function getLocalMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getLocalMonthRangeIso(monthKey: string): { startIso: string; endIso: string } {
  const parts = monthKey.split("-").map(Number);
  const year = parts[0] || new Date().getFullYear();
  const monthIdx = Math.max(0, Math.min(11, (parts[1] || 1) - 1));
  const start = new Date(year, monthIdx, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIdx + 1, 1, 0, 0, 0, 0);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

export function formatMonthKeyId(monthKey: string): string {
  const parts = monthKey.split("-").map(Number);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return monthKey;
  const d = new Date(parts[0], parts[1] - 1, 1);
  return d.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

export function resolveEmployeeBonusPercent(
  employee: Pick<Employee, "commissionBps"> | null | undefined,
  globalBonusPercent: number = DEFAULT_TRANSACTION_BONUS_PERCENT,
): number {
  const customBps = Number(employee?.commissionBps || 0);
  if (Number.isFinite(customBps) && customBps > 0) {
    return Number((customBps / 100).toFixed(3));
  }
  if (Number.isFinite(globalBonusPercent) && globalBonusPercent >= 0) {
    return Number(globalBonusPercent.toFixed(3));
  }
  return DEFAULT_TRANSACTION_BONUS_PERCENT;
}

export function resolveTransactionBonusRate(
  tx: Pick<Transaction, "bonusRate" | "bonusExempt">,
  employee: Pick<Employee, "commissionBps"> | null | undefined,
  globalBonusPercent: number = DEFAULT_TRANSACTION_BONUS_PERCENT,
): number {
  if (tx.bonusExempt) return 0;
  if (
    tx.bonusRate !== undefined &&
    tx.bonusRate !== null &&
    Number.isFinite(tx.bonusRate) &&
    tx.bonusRate >= 0
  ) {
    return tx.bonusRate;
  }
  return resolveEmployeeBonusPercent(employee, globalBonusPercent) / 100;
}

export function calculateTransactionBonusIdr(
  tx: Pick<Transaction, "status" | "totalIdr" | "bonusRate" | "bonusExempt">,
  employee: Pick<Employee, "commissionBps"> | null | undefined,
  globalBonusPercent: number = DEFAULT_TRANSACTION_BONUS_PERCENT,
): number {
  if (tx.status !== "paid") return 0;
  const amount = Math.max(0, Number(tx.totalIdr || 0));
  return Math.round(amount * resolveTransactionBonusRate(tx, employee, globalBonusPercent));
}

export function doesManualBonusMatchEmployee(
  bonus: Pick<ManualBonusRecord, "employeeId" | "employeeName" | "employeeEmail">,
  employee: Pick<Employee, "id" | "fullName" | "email"> | null | undefined,
): boolean {
  if (!employee) return false;
  if (
    doesRecordMatchEmployee(
      {
        employeeId: bonus.employeeId,
        employeeName: bonus.employeeName,
      },
      employee,
    )
  ) {
    return true;
  }
  const bonusEmail = (bonus.employeeEmail || "").trim().toLowerCase();
  const empEmail = (employee.email || "").trim().toLowerCase();
  return Boolean(bonusEmail && empEmail && bonusEmail === empEmail);
}

export interface EmployeeStatsSummary {
  employee: Employee;
  effectivePercent: number;
  attendedToday: boolean;
  attendanceDaysMonth: number;
  todayTxCount: number;
  todaySalesIdr: number;
  todayTxBonusIdr: number;
  todayManualBonusNetIdr: number;
  todayTotalBonusIdr: number;
  monthTxCount: number;
  monthSalesIdr: number;
  monthTxBonusIdr: number;
  monthManualAddIdr: number;
  monthManualSubtractIdr: number;
  monthManualNetIdr: number;
  monthTotalBonusIdr: number;
  monthWithdrawnIdr: number;
  monthRemainingBonusIdr: number;
}

export function buildEmployeeStatsSummary(params: {
  employee: Employee;
  transactions: Transaction[];
  attendances: AttendanceRecord[];
  manualBonuses: ManualBonusRecord[];
  globalBonusPercent: number;
  monthKey?: string;
  todayKey?: string;
}): EmployeeStatsSummary {
  const monthKey = params.monthKey || getLocalMonthKey();
  const todayKey = params.todayKey || getLocalDateKey();
  const { employee, transactions, attendances, manualBonuses, globalBonusPercent } = params;

  const effectivePercent = resolveEmployeeBonusPercent(employee, globalBonusPercent);

  const attDates = new Set<string>();
  let attendedToday = false;
  for (const att of attendances) {
    if (att.clockType !== "in") continue;
    if (!doesRecordMatchEmployee(att, employee)) continue;
    const parsed = new Date(att.createdAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const dk = getLocalDateKey(parsed);
    if (dk === todayKey) attendedToday = true;
    if (dk.startsWith(monthKey)) attDates.add(dk);
  }

  let todayTxCount = 0;
  let todaySalesIdr = 0;
  let todayTxBonusIdr = 0;
  let monthTxCount = 0;
  let monthSalesIdr = 0;
  let monthTxBonusIdr = 0;

  for (const tx of transactions) {
    if (tx.status !== "paid") continue;
    if (!isTransactionOwnedByEmployee(tx, employee)) continue;
    const parsed = new Date(tx.createdAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const dk = getLocalDateKey(parsed);
    const txTotal = Math.max(0, Number(tx.totalIdr || 0));
    const txBonus = calculateTransactionBonusIdr(tx, employee, globalBonusPercent);

    if (dk === todayKey) {
      todayTxCount += 1;
      todaySalesIdr += txTotal;
      todayTxBonusIdr += txBonus;
    }
    if (dk.startsWith(monthKey)) {
      monthTxCount += 1;
      monthSalesIdr += txTotal;
      monthTxBonusIdr += txBonus;
    }
  }

  let todayManualBonusNetIdr = 0;
  let monthManualAddIdr = 0;
  let monthManualSubtractIdr = 0;
  let monthWithdrawnIdr = 0;

  for (const row of manualBonuses) {
    if (!doesManualBonusMatchEmployee(row, employee)) continue;
    const amt = Math.abs(Number(row.amountIdr || 0));
    if (amt <= 0) continue;
    const rowDate = (row.dateKey || "").slice(0, 10);
    const rowMonth = (row.monthKey || rowDate.slice(0, 7)).slice(0, 7);

    if (rowDate === todayKey) {
      if (row.kind === "add") todayManualBonusNetIdr += amt;
      else if (row.kind === "subtract") todayManualBonusNetIdr -= amt;
    }
    if (rowMonth === monthKey) {
      if (row.kind === "add") monthManualAddIdr += amt;
      else if (row.kind === "subtract") monthManualSubtractIdr += amt;
      else if (row.kind === "withdraw") monthWithdrawnIdr += amt;
    }
  }

  const monthManualNetIdr = monthManualAddIdr - monthManualSubtractIdr;
  const monthTotalBonusIdr = Math.max(0, monthTxBonusIdr + monthManualNetIdr);
  const monthRemainingBonusIdr = Math.max(0, monthTotalBonusIdr - monthWithdrawnIdr);
  const todayTotalBonusIdr = Math.max(0, todayTxBonusIdr + todayManualBonusNetIdr);

  return {
    employee,
    effectivePercent,
    attendedToday,
    attendanceDaysMonth: attDates.size,
    todayTxCount,
    todaySalesIdr,
    todayTxBonusIdr,
    todayManualBonusNetIdr,
    todayTotalBonusIdr,
    monthTxCount,
    monthSalesIdr,
    monthTxBonusIdr,
    monthManualAddIdr,
    monthManualSubtractIdr,
    monthManualNetIdr,
    monthTotalBonusIdr,
    monthWithdrawnIdr,
    monthRemainingBonusIdr,
  };
}
