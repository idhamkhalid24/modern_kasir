import { describe, expect, it } from "vitest";
import type {
  AttendanceRecord,
  AttendanceUnlockRequest,
  DailyClosing,
  Employee,
} from "../types/pos";
import {
  DEFAULT_ATTENDANCE_RADIUS_METERS,
  DEFAULT_OFFICE_LOC,
  getLocalDateKey,
  getMissedAttendanceLock,
  getTransactionGateStatus,
  shiftLocalDateKey,
  validateAttendanceLocation,
} from "../utils/attendancePolicy";

const owner: Employee = {
  id: "emp-owner",
  outletId: "out-1",
  fullName: "Admin Owner",
  email: "owner@toko.id",
  phone: "",
  role: "owner",
  pinCode: "1111",
  commissionBps: 0,
  isActive: true,
};

const cashier: Employee = {
  id: "emp-kasir-1",
  outletId: "out-1",
  fullName: "Siti Rahma",
  email: "siti@toko.id",
  phone: "",
  role: "cashier",
  pinCode: "2222",
  commissionBps: 0,
  isActive: true,
};

describe("attendancePolicy (Rocky_Hijab rules)", () => {
  it("validates exact office coordinate and 200m radius limit", () => {
    expect(DEFAULT_OFFICE_LOC).toEqual({ lat: -6.786168, lng: 106.780918 });
    expect(DEFAULT_ATTENDANCE_RADIUS_METERS).toBe(200);

    // Tepat di titik kantor -> 0m (valid)
    const atOffice = validateAttendanceLocation({
      lat: -6.786168,
      lng: 106.780918,
    });
    expect(atOffice.ok).toBe(true);
    expect(atOffice.distanceMeters).toBe(0);

    // ~111m ke utara (0.001 derajat lintang) -> valid
    const withinRadius = validateAttendanceLocation({
      lat: -6.785168,
      lng: 106.780918,
    });
    expect(withinRadius.ok).toBe(true);
    expect(withinRadius.distanceMeters).toBeLessThanOrEqual(200);

    // ~555m ke utara (0.005 derajat lintang) -> ditolak
    const outsideRadius = validateAttendanceLocation({
      lat: -6.781168,
      lng: 106.780918,
    });
    expect(outsideRadius.ok).toBe(false);
    expect(outsideRadius.distanceMeters).toBeGreaterThan(200);

    // Tanpa koordinat GPS -> ditolak
    expect(validateAttendanceLocation({}).ok).toBe(false);
  });

  it("locks attendance & transactions if staff had no attendance yesterday (libur), until Admin approves unlock", () => {
    const now = new Date(2026, 11, 11, 10, 0, 0);
    const todayKey = getLocalDateKey(now);
    const yesterdayKey = shiftLocalDateKey(todayKey, -1);

    // Tidak ada absen kemarin & belum ada approval -> terkunci
    const lockedGate = getTransactionGateStatus({
      user: cashier,
      attendances: [],
      unlockRequests: [],
      closings: [],
      now,
    });
    expect(lockedGate.allowed).toBe(false);
    expect(lockedGate.reason).toBe("missed_previous_day");
    expect(lockedGate.missedLock?.missedDate).toBe(yesterdayKey);

    // Pending unlock masih tetap terkunci
    const pendingUnlock: AttendanceUnlockRequest = {
      id: "ul-1",
      outletId: "out-1",
      employeeId: cashier.id,
      employeeName: cashier.fullName,
      missedDate: yesterdayKey,
      targetDate: todayKey,
      reason: "Kemarin libur",
      status: "pending",
      createdAt: now.toISOString(),
    };
    const stillLocked = getMissedAttendanceLock({
      user: cashier,
      attendances: [],
      unlockRequests: [pendingUnlock],
      now,
    });
    expect(stillLocked?.pendingRequest?.id).toBe("ul-1");

    // Setelah Admin setujui -> terbuka untuk Absen Masuk, lalu setelah Absen Masuk baru boleh transaksi
    const approvedUnlock: AttendanceUnlockRequest = {
      ...pendingUnlock,
      status: "approved",
      reviewedBy: "Admin Owner",
    };
    const unlockedNeedsClockIn = getTransactionGateStatus({
      user: cashier,
      attendances: [],
      unlockRequests: [approvedUnlock],
      closings: [],
      now,
    });
    expect(unlockedNeedsClockIn.allowed).toBe(false);
    expect(unlockedNeedsClockIn.reason).toBe("needs_clock_in");
    expect(unlockedNeedsClockIn.missedLock).toBeNull();

    // Setelah absen masuk hari ini -> boleh transaksi
    const todayAtt: AttendanceRecord = {
      id: "att-today",
      employeeId: cashier.id,
      employeeName: cashier.fullName,
      clockType: "in",
      locationLabel: "Radius · 5m",
      note: "",
      createdAt: new Date(2026, 11, 11, 8, 30, 0).toISOString(),
    };
    const readyToSell = getTransactionGateStatus({
      user: cashier,
      attendances: [todayAtt],
      unlockRequests: [approvedUnlock],
      closings: [],
      now,
    });
    expect(readyToSell.allowed).toBe(true);
    expect(readyToSell.reason).toBe("clocked_in");
  });

  it("allows direct clock-in today when staff clocked in yesterday", () => {
    const now = new Date(2026, 11, 11, 8, 5, 0);
    const yesterdayAtt: AttendanceRecord = {
      id: "att-yd",
      employeeId: cashier.id,
      employeeName: cashier.fullName,
      clockType: "in",
      locationLabel: "Radius · 10m",
      note: "",
      createdAt: new Date(2026, 11, 10, 8, 0, 0).toISOString(),
    };

    const gate = getTransactionGateStatus({
      user: cashier,
      attendances: [yesterdayAtt],
      unlockRequests: [],
      closings: [],
      now,
    });
    expect(gate.allowed).toBe(false);
    expect(gate.reason).toBe("needs_clock_in");
    expect(gate.missedLock).toBeNull();
  });

  it("blocks staff transactions after Admin closing (global or per-user) while allowing admin & canceled exemptions", () => {
    const now = new Date(2026, 11, 11, 21, 0, 0);
    const todayKey = getLocalDateKey(now);
    const todayAtt: AttendanceRecord = {
      id: "att-today",
      employeeId: cashier.id,
      employeeName: cashier.fullName,
      clockType: "in",
      locationLabel: "Radius · 5m",
      note: "",
      createdAt: new Date(2026, 11, 11, 8, 30, 0).toISOString(),
    };

    const globalClosing: DailyClosing = {
      id: "close-global",
      outletId: "out-1",
      dateKey: todayKey,
      scope: "global",
      targetEmployeeName: "",
      isClosed: true,
      canceledEmployeeIds: [],
      closedByName: "Admin Owner",
      note: "Tutup toko",
      closedAt: now.toISOString(),
    };

    // Kasir terkunci saat Admin closing global
    const closedGate = getTransactionGateStatus({
      user: cashier,
      attendances: [todayAtt],
      unlockRequests: [],
      closings: [globalClosing],
      now,
    });
    expect(closedGate.allowed).toBe(false);
    expect(closedGate.reason).toBe("closed_today");

    // Admin tetap bisa transaksi walau tanpa absen & sudah closing
    const adminGate = getTransactionGateStatus({
      user: owner,
      attendances: [],
      unlockRequests: [],
      closings: [globalClosing],
      now,
    });
    expect(adminGate.allowed).toBe(true);
    expect(adminGate.reason).toBe("admin");

    // Jika Admin membatalkan closing khusus kasir ini dari closing global -> terbuka lagi
    const exemptedClosing: DailyClosing = {
      ...globalClosing,
      canceledEmployeeIds: [cashier.id],
    };
    const reopenedGate = getTransactionGateStatus({
      user: cashier,
      attendances: [todayAtt],
      unlockRequests: [],
      closings: [exemptedClosing],
      now,
    });
    expect(reopenedGate.allowed).toBe(true);
  });
});
