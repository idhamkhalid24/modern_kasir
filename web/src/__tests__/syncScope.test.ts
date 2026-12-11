import { describe, expect, it } from "vitest";
import {
  ALL_LIVE_SYNC_SECTIONS,
  getTransactionSyncWindow,
  resolveSyncSections,
} from "../utils/syncScope";

describe("syncScope", () => {
  it("resolves all sections when none specified or empty", () => {
    const allDefault = resolveSyncSections();
    const allEmpty = resolveSyncSections([]);
    expect(allDefault.size).toBe(ALL_LIVE_SYNC_SECTIONS.length);
    expect(allEmpty.size).toBe(ALL_LIVE_SYNC_SECTIONS.length);
  });

  it("resolves only targeted dirty sections for incremental realtime sync", () => {
    const targeted = resolveSyncSections(["outlets", "transactions"]);
    expect(targeted.size).toBe(2);
    expect(targeted.has("outlets")).toBe(true);
    expect(targeted.has("transactions")).toBe(true);
    expect(targeted.has("catalog")).toBe(false);
    expect(targeted.has("attendances")).toBe(false);
  });

  it("loads full recent window for admin roles (owner/manager)", () => {
    const now = new Date("2026-12-11T16:30:00");
    expect(getTransactionSyncWindow("owner", now)).toEqual({
      limit: 200,
      createdAfterIso: null,
    });
    expect(getTransactionSyncWindow("manager", now)).toEqual({
      limit: 200,
      createdAfterIso: null,
    });
  });

  it("scopes non-admin transaction queries to local start of today", () => {
    const now = new Date(2026, 11, 11, 16, 30, 0);
    const expectedStart = new Date(2026, 11, 11, 0, 0, 0, 0).toISOString();

    for (const role of ["cashier", "warehouse", undefined] as const) {
      expect(getTransactionSyncWindow(role, now)).toEqual({
        limit: 80,
        createdAfterIso: expectedStart,
      });
    }
  });
});
