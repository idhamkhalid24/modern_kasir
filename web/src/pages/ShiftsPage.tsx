import React, { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  KeyRound,
  Lock,
  Unlock,
  UserCheck,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import {
  formatDateKeyId,
  getClockInOnDate,
  getClosingStatusForUserToday,
  getLocalDateKey,
} from "../utils/attendancePolicy";
import { formatRupiah } from "../utils/pricing";
import { isAdminRole, ROLE_LABELS } from "../utils/roles";
import { getVisibleTransactionsForUser, isSameLocalCalendarDay } from "../utils/transactionFilters";

export function ShiftsPage() {
  const {
    currentUser,
    employees,
    attendances,
    dailyClosings,
    transactions,
    transactionGate,
    lockOperatorScreen,
    clockAttendance,
    closeTransactionsToday,
    cancelClosingToday,
    activeShift,
    shiftHistory,
    cashMovements,
    openShift,
    addCashMovement,
    closeShift,
    confirmActionPin,
  } = usePos();

  const isAdmin = isAdminRole(currentUser?.role);
  const todayKey = getLocalDateKey();
  const [closingTarget, setClosingTarget] = useState<string>("global");
  const [closingNote, setClosingNote] = useState("");
  const [closingBusy, setClosingBusy] = useState(false);

  const [openingCash, setOpeningCash] = useState("300000");
  const [openNote, setOpenNote] = useState("");
  const [actualCash, setActualCash] = useState("");
  const [closeNote, setCloseNote] = useState("");

  const [movType, setMovType] = useState<"in" | "out">("out");
  const [movAmount, setMovAmount] = useState("");
  const [movCat, setMovCat] = useState("Operasional Toko");
  const [movNote, setMovNote] = useState("");

  const staffUsers = useMemo(
    () => employees.filter((e) => e.isActive && !isAdminRole(e.role)),
    [employees],
  );

  const todayUserSummary = useMemo(() => {
    const visibleToday = getVisibleTransactionsForUser(transactions, currentUser).filter(
      (t) => isSameLocalCalendarDay(t.createdAt) && t.status === "paid",
    );
    const totalIdr = visibleToday.reduce((sum, t) => sum + t.totalIdr, 0);
    return {
      count: visibleToday.length,
      totalIdr,
    };
  }, [transactions, currentUser]);

  const selectedTargetEmp =
    closingTarget !== "global" ? staffUsers.find((e) => e.id === closingTarget) || null : null;

  const activeClosingForSelection = useMemo(() => {
    if (closingTarget === "global") {
      const globalRow = dailyClosings.find(
        (c) => c.isClosed && c.dateKey === todayKey && c.scope === "global",
      );
      return {
        isClosed: Boolean(globalRow),
        mode: globalRow ? ("global" as const) : ("none" as const),
        closing: globalRow || null,
      };
    }
    return getClosingStatusForUserToday({
      user: selectedTargetEmp,
      closings: dailyClosings,
    });
  }, [closingTarget, dailyClosings, todayKey, selectedTargetEmp]);

  const handleAdminCloseToday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (closingBusy) return;
    const label =
      closingTarget === "global"
        ? "Tutup transaksi SEMUA STAF (Closing Global) hari ini"
        : `Tutup transaksi untuk ${selectedTargetEmp?.fullName || "staf"}`;
    if (!(await confirmActionPin(label))) return;
    setClosingBusy(true);
    try {
      const res = await closeTransactionsToday({
        scope: closingTarget === "global" ? "global" : "user",
        targetEmployeeId: selectedTargetEmp?.id,
        note: closingNote,
      });
      if (res.ok) setClosingNote("");
    } finally {
      setClosingBusy(false);
    }
  };

  const handleAdminCancelClosing = async () => {
    const closing = activeClosingForSelection.closing;
    if (!closing || closingBusy) return;
    const label =
      closingTarget === "global"
        ? "Batal Closing Global hari ini"
        : `Batal Closing untuk ${selectedTargetEmp?.fullName || "staf"}`;
    if (!(await confirmActionPin(label))) return;
    setClosingBusy(true);
    try {
      await cancelClosingToday({
        closingId: closing.id,
        targetEmployee: selectedTargetEmp,
      });
    } finally {
      setClosingBusy(false);
    }
  };

  const handleClockQuick = async (clockType: "in" | "out") => {
    const gps = await getDeviceGpsCoordinates();
    await clockAttendance({
      clockType,
      latitude: gps.lat,
      longitude: gps.lng,
      locationLabel: gps.label,
      note: clockType === "in" ? "Absen masuk dari menu Shift" : "Absen pulang / ganti shift",
    });
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await confirmActionPin("Buka shift laci kasir"))) return;
    await openShift(Math.max(0, Number(openingCash || 0)), openNote);
    setOpenNote("");
  };

  const handleCashMov = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(movAmount || 0));
    if (amt <= 0) return;
    const label = `Catat kas ${movType === "in" ? "masuk" : "keluar"}`;
    if (!(await confirmActionPin(label))) return;
    await addCashMovement(movType, amt, movCat, movNote);
    setMovAmount("");
    setMovNote("");
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    if (!(await confirmActionPin("Tutup catatan laci kas"))) return;
    const actual = actualCash === "" ? activeShift.expectedCashIdr : Number(actualCash);
    await closeShift(Math.max(0, actual), closeNote);
    setActualCash("");
    setCloseNote("");
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">Shift, Ganti Kasir &amp; Tutup Transaksi</h1>
        <p className="text-xs text-text-muted">
          Status absen, pergantian shift operator (PIN), penutupan transaksi harian oleh Admin, dan
          catatan kas laci opsional.
        </p>
      </div>

      {/* 1. Status Kerja & Ganti Shift Kasir */}
      <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-text">
            <UserCheck className="h-5 w-5 text-accent" />
            <span>
              Shift Aktif: {currentUser?.fullName || "Kasir"} (
              {ROLE_LABELS[currentUser?.role || "cashier"]})
            </span>
          </div>
          <span
            className={`rounded-pill px-2.5 py-0.5 text-xs font-bold ${
              transactionGate.allowed
                ? "bg-emerald-50 text-success"
                : transactionGate.reason === "closed_today"
                  ? "bg-amber-100 text-warning"
                  : "bg-red-50 text-danger"
            }`}
          >
            {transactionGate.allowed
              ? "Transaksi Terbuka"
              : transactionGate.reason === "closed_today"
                ? "Sudah Closing"
                : "Terkunci"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
          <div className="rounded-md bg-bg p-3">
            <div className="text-text-muted">Absen Masuk Hari Ini</div>
            <div className="mt-1 font-mono text-sm font-bold text-text">
              {transactionGate.clockInToday
                ? new Date(transactionGate.clockInToday.createdAt).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  }) + " WIB"
                : isAdmin
                  ? "Admin Bebas"
                  : "Belum Absen"}
            </div>
          </div>
          <div className="rounded-md bg-bg p-3">
            <div className="text-text-muted">Transaksi Hari Ini</div>
            <div className="mt-1 font-mono text-sm font-bold text-text">
              {todayUserSummary.count} Trx
            </div>
          </div>
          <div className="col-span-2 rounded-md bg-bg p-3 sm:col-span-1">
            <div className="text-text-muted">Omzet Hari Ini</div>
            <div className="mt-1 font-mono text-sm font-bold text-accent">
              {formatRupiah(todayUserSummary.totalIdr)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={lockOperatorScreen}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-bold text-on-accent"
          >
            <KeyRound className="h-4 w-4" />
            <span>Ganti Shift / Kasir (PIN)</span>
          </button>
          {!isAdmin && !transactionGate.clockInToday && (
            <button
              type="button"
              disabled={Boolean(transactionGate.missedLock) || transactionGate.reason === "closed_today"}
              onClick={() => void handleClockQuick("in")}
              className="inline-flex items-center gap-1.5 rounded-md bg-success px-3.5 py-2 text-xs font-bold text-white disabled:opacity-45"
            >
              <Clock className="h-4 w-4" />
              <span>Absen Masuk</span>
            </button>
          )}
          {transactionGate.clockInToday && (
            <button
              type="button"
              onClick={() => void handleClockQuick("out")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3.5 py-2 text-xs font-semibold text-text hover:border-accent"
            >
              <Clock className="h-4 w-4 text-text-muted" />
              <span>Catat Absen Pulang</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Khusus Admin: Tutup Transaksi / Closing Hari Ini (Global atau Per User) */}
      {isAdmin && (
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-bold text-text">
                <Lock className="h-5 w-5 text-danger" />
                <span>Tutup Transaksi Hari Ini (Closing Admin)</span>
              </div>
              <p className="mt-0.5 text-xs text-text-muted">
                Tanggal {formatDateKeyId(todayKey)}. Closing mengunci transaksi staff (bisa pilih
                Semua Staff / Global atau Per Shift/User).
              </p>
            </div>
            <span
              className={`rounded-pill px-2.5 py-0.5 text-xs font-bold ${
                activeClosingForSelection.isClosed
                  ? "bg-red-50 text-danger"
                  : "bg-emerald-50 text-success"
              }`}
            >
              {activeClosingForSelection.isClosed ? "Sudah Closing" : "Belum Closing"}
            </span>
          </div>

          <form onSubmit={handleAdminCloseToday} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-text-muted">
                Target Penutupan Transaksi
              </label>
              <select
                value={closingTarget}
                onChange={(e) => setClosingTarget(e.target.value)}
                className="w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm font-medium"
              >
                <option value="global">Semua Staff (Global)</option>
                {staffUsers.map((emp) => {
                  const st = getClosingStatusForUserToday({ user: emp, closings: dailyClosings });
                  const att = getClockInOnDate(attendances, emp, todayKey);
                  const statusLabel = st.isClosed
                    ? st.mode === "global"
                      ? "SUDAH CLOSING GLOBAL"
                      : "SUDAH CLOSING"
                    : att
                      ? "SUDAH ABSEN"
                      : "BELUM ABSEN";
                  return (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({ROLE_LABELS[emp.role]}) - {statusLabel}
                    </option>
                  );
                })}
              </select>
            </div>

            <input
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder="Catatan penutupan / shift (opsional)"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="submit"
                disabled={activeClosingForSelection.isClosed || closingBusy}
                className="flex items-center justify-center gap-1.5 rounded-md bg-danger py-2.5 text-sm font-bold text-white disabled:opacity-45"
              >
                <Lock className="h-4 w-4" />
                <span>Tutup Transaksi (Closing)</span>
              </button>
              <button
                type="button"
                disabled={!activeClosingForSelection.isClosed || closingBusy}
                onClick={() => void handleAdminCancelClosing()}
                className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2.5 text-sm font-bold text-text hover:border-accent disabled:opacity-45"
              >
                <Unlock className="h-4 w-4 text-accent" />
                <span>Batal Closing</span>
              </button>
            </div>
          </form>

          {staffUsers.length > 0 && (
            <div className="space-y-1.5 border-t border-border pt-3">
              <div className="text-xs font-bold uppercase text-text-muted">
                Status Staf Hari Ini ({formatDateKeyId(todayKey)})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {staffUsers.map((emp) => {
                  const st = getClosingStatusForUserToday({ user: emp, closings: dailyClosings });
                  const att = getClockInOnDate(attendances, emp, todayKey);
                  return (
                    <div
                      key={emp.id}
                      onClick={() => setClosingTarget(emp.id)}
                      className={`flex cursor-pointer items-center justify-between rounded-md border p-2.5 text-xs ${
                        closingTarget === emp.id
                          ? "border-accent bg-teal-50/40"
                          : "border-border bg-bg"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-text">{emp.fullName}</div>
                        <div className="text-[11px] text-text-muted">
                          {att
                            ? `Absen ${new Date(att.createdAt).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })} WIB`
                            : "Belum absen masuk"}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                          st.isClosed
                            ? "bg-emerald-100 text-success"
                            : att
                              ? "bg-amber-100 text-warning"
                              : "bg-red-100 text-danger"
                        }`}
                      >
                        {st.isClosed
                          ? st.mode === "global"
                            ? "Closing Global"
                            : "Closing"
                          : att
                            ? "Aktif"
                            : "Belum Absen"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Catatan Kas Kecil & Laci Kasir (Opsional) */}
      {!activeShift ? (
        <div className="max-w-md rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="mb-2 flex items-center gap-2 font-bold text-text">
            <Unlock className="h-5 w-5 text-accent" />
            <span>Catatan Laci Kas &amp; Kas Kecil (Opsional)</span>
          </div>
          <p className="mb-3 text-xs text-text-muted">
            Jika ingin menghitung uang fisik laci &amp; petty cash, mulai pencatatan kas laci di
            bawah ini. (Transaksi kasir tetap berjalan meski ini tidak dibuka).
          </p>
          <form onSubmit={handleOpenShift} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Modal Awal Laci Kasir (Rp)
              </label>
              <input
                type="number"
                min={0}
                required
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-base font-bold"
              />
            </div>
            <input
              value={openNote}
              onChange={(e) => setOpenNote(e.target.value)}
              placeholder="Catatan (misal: Shift Pagi)"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
            >
              Mulai Catatan Laci Kas
            </button>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-text">
                <Clock className="h-5 w-5 text-accent" />
                <span>Catatan Laci: {activeShift.cashierName}</span>
              </div>
              <span className="rounded-pill bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-success">
                AKTIF
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-md bg-bg p-3">
                <div className="text-text-muted">Modal Awal</div>
                <div className="mt-1 font-mono text-sm font-bold text-text">
                  {formatRupiah(activeShift.openingCashIdr)}
                </div>
              </div>
              <div className="rounded-md bg-bg p-3">
                <div className="text-text-muted">Penjualan Tunai</div>
                <div className="mt-1 font-mono text-sm font-bold text-success">
                  {formatRupiah(activeShift.cashSalesIdr)}
                </div>
              </div>
              <div className="rounded-md bg-bg p-3">
                <div className="text-text-muted">Non-Tunai / Midtrans</div>
                <div className="mt-1 font-mono text-sm font-bold text-accent">
                  {formatRupiah(activeShift.nonCashSalesIdr)}
                </div>
              </div>
              <div className="rounded-md bg-bg p-3">
                <div className="text-text-muted">Kas Masuk / Keluar</div>
                <div className="mt-1 font-mono text-xs font-bold text-text">
                  +{formatRupiah(activeShift.pettyCashInIdr)} / -
                  {formatRupiah(activeShift.pettyCashOutIdr)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-accent/30 bg-teal-50 p-3">
              <span className="text-sm font-semibold text-accent">Kas Tunai Sistem Seharusnya</span>
              <span className="font-mono text-lg font-bold text-accent">
                {formatRupiah(activeShift.expectedCashIdr)}
              </span>
            </div>

            <form onSubmit={handleCloseShift} className="space-y-3 border-t border-border pt-3">
              <div className="text-sm font-bold text-text">Tutup Catatan Laci &amp; Rekonsiliasi</div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">
                  Uang Tunai Fisik di Laci (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={actualCash}
                  onChange={(e) => setActualCash(e.target.value)}
                  placeholder={String(activeShift.expectedCashIdr)}
                  className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm font-bold"
                />
              </div>
              <input
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                placeholder="Catatan laci (opsional)"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-md border border-danger bg-red-50 py-2.5 text-sm font-bold text-danger"
              >
                <Lock className="h-4 w-4" />
                <span>Tutup Laci &amp; Kirim Rekap Telegram</span>
              </button>
            </form>
          </div>

          {/* Petty Cash Form & List */}
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
            <h2 className="text-base font-bold text-text">Catat Kas Kecil (Petty Cash)</h2>
            <form onSubmit={handleCashMov} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMovType("out")}
                  className={`flex items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-semibold ${
                    movType === "out"
                      ? "border-danger bg-red-50 text-danger"
                      : "border-border text-text"
                  }`}
                >
                  <ArrowUpRight className="h-4 w-4" />
                  <span>Kas Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMovType("in")}
                  className={`flex items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-semibold ${
                    movType === "in"
                      ? "border-success bg-emerald-50 text-success"
                      : "border-border text-text"
                  }`}
                >
                  <ArrowDownLeft className="h-4 w-4" />
                  <span>Kas Masuk</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min={1}
                  value={movAmount}
                  onChange={(e) => setMovAmount(e.target.value)}
                  placeholder="Nominal (Rp)"
                  className="rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                />
                <input
                  value={movCat}
                  onChange={(e) => setMovCat(e.target.value)}
                  placeholder="Kategori"
                  className="rounded-md border border-border px-3 py-2 text-sm"
                />
              </div>
              <input
                value={movNote}
                onChange={(e) => setMovNote(e.target.value)}
                placeholder="Keterangan (misal: beli plastik kresek / token listrik)"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-md bg-accent py-2 text-sm font-semibold text-on-accent"
              >
                Simpan Catatan Kas
              </button>
            </form>

            <div className="border-t border-border pt-3">
              <div className="mb-2 text-xs font-bold uppercase text-text-muted">
                Riwayat Kas Laci Ini
              </div>
              {cashMovements.length === 0 ? (
                <p className="text-xs text-text-muted">Belum ada catatan kas masuk/keluar.</p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {cashMovements.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-md bg-bg px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-text">
                          {m.category} - {m.note || "-"}
                        </div>
                        <div className="text-[11px] text-text-muted">{m.createdBy}</div>
                      </div>
                      <span
                        className={`font-mono font-bold ${
                          m.movementType === "in" ? "text-success" : "text-danger"
                        }`}
                      >
                        {m.movementType === "in" ? "+" : "-"}
                        {formatRupiah(m.amountIdr)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {shiftHistory.length > 0 && (
        <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
          <div className="mb-2 text-sm font-bold text-text">Riwayat Tutup Laci</div>
          <div className="space-y-2">
            {shiftHistory.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-bg px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-text">{s.cashierName}</span>
                  <span className="ml-2 text-text-muted">
                    Tunai {formatRupiah(s.cashSalesIdr)} | Non-Tunai{" "}
                    {formatRupiah(s.nonCashSalesIdr)}
                  </span>
                </div>
                <div className="font-mono font-bold">
                  Fisik {formatRupiah(s.actualCashIdr || 0)} (Selisih:{" "}
                  <span className={s.discrepancyIdr === 0 ? "text-success" : "text-danger"}>
                    {formatRupiah(s.discrepancyIdr)}
                  </span>
                  )
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
