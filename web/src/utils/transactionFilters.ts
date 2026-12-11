import type { Employee, Transaction } from "../types/pos";
import { isAdminRole } from "./roles";

export function isSameLocalCalendarDay(isoDate: string, refDate: Date = new Date()): boolean {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getFullYear() === refDate.getFullYear() &&
    parsed.getMonth() === refDate.getMonth() &&
    parsed.getDate() === refDate.getDate()
  );
}

export function isTransactionOwnedByEmployee(
  tx: Pick<Transaction, "cashierId" | "cashierName">,
  user: Pick<Employee, "id" | "fullName"> | null,
): boolean {
  if (!user) return false;
  if (tx.cashierId && user.id && tx.cashierId === user.id) {
    return true;
  }
  const txName = (tx.cashierName || "").trim().toLowerCase();
  const userName = (user.fullName || "").trim().toLowerCase();
  return Boolean(txName && userName && txName === userName);
}

export function getVisibleTransactionsForUser(
  transactions: Transaction[],
  user: Employee | null,
  now: Date = new Date(),
): Transaction[] {
  if (isAdminRole(user?.role)) {
    return transactions;
  }
  return transactions.filter(
    (tx) => isSameLocalCalendarDay(tx.createdAt, now) && isTransactionOwnedByEmployee(tx, user),
  );
}
