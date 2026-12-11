import type { UserRole } from "../types/pos";
import { isAdminRole } from "./roles";

export type LiveSyncSection =
  | "outlets"
  | "catalog"
  | "customers"
  | "promos"
  | "transactions"
  | "profiles"
  | "attendances"
  | "unlockRequests"
  | "closings"
  | "manualBonuses";

export const ALL_LIVE_SYNC_SECTIONS: readonly LiveSyncSection[] = [
  "outlets",
  "catalog",
  "customers",
  "promos",
  "transactions",
  "profiles",
  "attendances",
  "unlockRequests",
  "closings",
  "manualBonuses",
];

export function resolveSyncSections(sections?: LiveSyncSection[]): Set<LiveSyncSection> {
  if (!sections || sections.length === 0) {
    return new Set(ALL_LIVE_SYNC_SECTIONS);
  }
  return new Set(sections);
}

export function getTransactionSyncWindow(
  role: UserRole | undefined,
  now: Date = new Date(),
): { limit: number; createdAfterIso: string | null } {
  if (isAdminRole(role)) {
    return { limit: 200, createdAfterIso: null };
  }
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return {
    limit: 80,
    createdAfterIso: startOfToday.toISOString(),
  };
}
