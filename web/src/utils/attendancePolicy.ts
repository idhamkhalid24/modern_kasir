import type {
  AttendanceRecord,
  AttendanceUnlockRequest,
  DailyClosing,
  Employee,
} from "../types/pos";
import { isAdminRole } from "./roles";

// Koordinat & radius absensi mengikuti Rocky_Hijab
export const DEFAULT_OFFICE_LOC = {
  lat: -6.786168,
  lng: 106.780918,
} as const;

export const DEFAULT_ATTENDANCE_RADIUS_METERS = 200;

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shiftLocalDateKey(dateKey: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").slice(0, 10));
  if (!match) return getLocalDateKey();
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays);
  return getLocalDateKey(d);
}

export function formatDateKeyId(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").slice(0, 10));
  if (!match) return dateKey || "-";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusMeters = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function validateAttendanceLocation(input: {
  lat?: number;
  lng?: number;
  officeLat?: number;
  officeLng?: number;
  radiusMeters?: number;
}): {
  ok: boolean;
  distanceMeters: number | null;
  radiusMeters: number;
  message: string;
} {
  const officeLat =
    typeof input.officeLat === "number" && Number.isFinite(input.officeLat)
      ? input.officeLat
      : DEFAULT_OFFICE_LOC.lat;
  const officeLng =
    typeof input.officeLng === "number" && Number.isFinite(input.officeLng)
      ? input.officeLng
      : DEFAULT_OFFICE_LOC.lng;
  const radiusMeters =
    typeof input.radiusMeters === "number" &&
    Number.isFinite(input.radiusMeters) &&
    input.radiusMeters > 0
      ? input.radiusMeters
      : DEFAULT_ATTENDANCE_RADIUS_METERS;

  if (
    typeof input.lat !== "number" ||
    typeof input.lng !== "number" ||
    !Number.isFinite(input.lat) ||
    !Number.isFinite(input.lng)
  ) {
    return {
      ok: false,
      distanceMeters: null,
      radiusMeters,
      message: "GPS gagal / izin lokasi ditolak. Pastikan GPS aktif sebelum absen.",
    };
  }

  const dist = calculateDistanceMeters(input.lat, input.lng, officeLat, officeLng);
  const rounded = Math.round(dist);
  if (dist > radiusMeters) {
    return {
      ok: false,
      distanceMeters: rounded,
      radiusMeters,
      message: `Di luar radius absen (${rounded}m / maks ${radiusMeters}m).`,
    };
  }

  return {
    ok: true,
    distanceMeters: rounded,
    radiusMeters,
    message: `Radius · ${rounded}m`,
  };
}

export function normalizeEmployeeKey(name?: string): string {
  return String(name || "").trim().toLowerCase();
}

export function doesRecordMatchEmployee(
  record: { employeeId?: string; employeeName?: string },
  user: Pick<Employee, "id" | "fullName"> | null,
): boolean {
  if (!user) return false;
  if (record.employeeId && user.id && record.employeeId === user.id) {
    return true;
  }
  const recName = normalizeEmployeeKey(record.employeeName);
  const userName = normalizeEmployeeKey(user.fullName);
  return Boolean(recName && userName && recName === userName);
}

export function getClockInOnDate(
  attendances: AttendanceRecord[],
  user: Pick<Employee, "id" | "fullName"> | null,
  dateKey: string,
): AttendanceRecord | null {
  if (!user) return null;
  for (const a of attendances) {
    if (a.clockType !== "in") continue;
    const parsed = new Date(a.createdAt);
    if (Number.isNaN(parsed.getTime())) continue;
    if (getLocalDateKey(parsed) !== dateKey) continue;
    if (doesRecordMatchEmployee(a, user)) {
      return a;
    }
  }
  return null;
}

export interface MissedAttendanceLock {
  missedDate: string;
  targetDate: string;
  pendingRequest: AttendanceUnlockRequest | null;
}

export function getMissedAttendanceLock(params: {
  user: Pick<Employee, "id" | "fullName" | "role"> | null;
  attendances: AttendanceRecord[];
  unlockRequests: AttendanceUnlockRequest[];
  now?: Date;
}): MissedAttendanceLock | null {
  const { user, attendances, unlockRequests, now = new Date() } = params;
  if (!user || isAdminRole(user.role)) return null;

  const targetDate = getLocalDateKey(now);
  if (getClockInOnDate(attendances, user, targetDate)) {
    return null;
  }

  const missedDate = shiftLocalDateKey(targetDate, -1);
  if (getClockInOnDate(attendances, user, missedDate)) {
    return null;
  }

  const matchingRequests = unlockRequests.filter(
    (r) =>
      doesRecordMatchEmployee(r, user) &&
      (r.targetDate === targetDate || r.missedDate === missedDate),
  );

  if (matchingRequests.some((r) => r.status === "approved")) {
    return null;
  }

  const pendingRequest = matchingRequests.find((r) => r.status === "pending") || null;
  return {
    missedDate,
    targetDate,
    pendingRequest,
  };
}

export function getClosingStatusForUserToday(params: {
  user: Pick<Employee, "id" | "fullName"> | null;
  closings: DailyClosing[];
  now?: Date;
}): {
  isClosed: boolean;
  mode: "none" | "user" | "global";
  closing: DailyClosing | null;
} {
  const { user, closings, now = new Date() } = params;
  const today = getLocalDateKey(now);
  const activeToday = closings.filter((c) => c.isClosed && c.dateKey === today);

  if (user) {
    const userClosing = activeToday.find(
      (c) =>
        c.scope === "user" &&
        doesRecordMatchEmployee(
          { employeeId: c.targetEmployeeId, employeeName: c.targetEmployeeName },
          user,
        ),
    );
    if (userClosing) {
      return { isClosed: true, mode: "user", closing: userClosing };
    }
  }

  const globalClosing = activeToday.find((c) => c.scope === "global") || null;
  if (globalClosing) {
    const userNameKey = normalizeEmployeeKey(user?.fullName);
    const canceledList = globalClosing.canceledEmployeeIds || [];
    const isExempt =
      Boolean(user && canceledList.includes(user.id)) ||
      Boolean(userNameKey && canceledList.includes(userNameKey));
    if (!isExempt) {
      return { isClosed: true, mode: "global", closing: globalClosing };
    }
  }

  return { isClosed: false, mode: "none", closing: null };
}

export interface TransactionGateResult {
  allowed: boolean;
  reason: "unauthenticated" | "admin" | "closed_today" | "missed_previous_day" | "needs_clock_in" | "clocked_in";
  message: string;
  clockInToday: AttendanceRecord | null;
  missedLock: MissedAttendanceLock | null;
  closingStatus: ReturnType<typeof getClosingStatusForUserToday>;
}

export function getTransactionGateStatus(params: {
  user: Employee | null;
  attendances: AttendanceRecord[];
  unlockRequests: AttendanceUnlockRequest[];
  closings: DailyClosing[];
  now?: Date;
}): TransactionGateResult {
  const { user, attendances, unlockRequests, closings, now = new Date() } = params;
  const today = getLocalDateKey(now);
  const clockInToday = getClockInOnDate(attendances, user, today);
  const closingStatus = getClosingStatusForUserToday({ user, closings, now });

  if (!user) {
    return {
      allowed: false,
      reason: "unauthenticated",
      message: "Silakan login terlebih dahulu.",
      clockInToday: null,
      missedLock: null,
      closingStatus,
    };
  }

  if (isAdminRole(user.role)) {
    return {
      allowed: true,
      reason: "admin",
      message: "Admin bebas transaksi kapan saja.",
      clockInToday,
      missedLock: null,
      closingStatus,
    };
  }

  if (closingStatus.isClosed) {
    return {
      allowed: false,
      reason: "closed_today",
      message: "Transaksi sudah closing / ditutup Admin hari ini.",
      clockInToday,
      missedLock: null,
      closingStatus,
    };
  }

  if (clockInToday) {
    return {
      allowed: true,
      reason: "clocked_in",
      message: "Sudah absen masuk & siap transaksi.",
      clockInToday,
      missedLock: null,
      closingStatus,
    };
  }

  const missedLock = getMissedAttendanceLock({ user, attendances, unlockRequests, now });
  if (missedLock) {
    return {
      allowed: false,
      reason: "missed_previous_day",
      message: `Akses kerja terkunci karena tidak ada absen tanggal ${formatDateKeyId(missedLock.missedDate)}. Minta buka fitur ke Admin dulu.`,
      clockInToday: null,
      missedLock,
      closingStatus,
    };
  }

  return {
    allowed: false,
    reason: "needs_clock_in",
    message: "Lakukan Absen Masuk terlebih dahulu sebelum memulai transaksi.",
    clockInToday: null,
    missedLock: null,
    closingStatus,
  };
}
