import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Edit3,
  KeyRound,
  Lock,
  MapPin,
  MinusCircle,
  Plus,
  PlusCircle,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import type { ManualBonusKind, ManualBonusRecord, UserRole } from "../types/pos";
import {
  doesRecordMatchEmployee,
  formatDateKeyId,
  getClockInOnDate,
  getClosingStatusForUserToday,
  getLocalDateKey,
  validateAttendanceLocation,
} from "../utils/attendancePolicy";
import {
  buildEmployeeStatsSummary,
  calculateTransactionBonusIdr,
  doesManualBonusMatchEmployee,
  formatMonthKeyId,
  getLocalMonthKey,
  resolveTransactionBonusRate,
} from "../utils/bonusPolicy";
import { formatRupiah } from "../utils/pricing";
import { isAdminRole, ROLE_LABELS } from "../utils/roles";
import { isTransactionOwnedByEmployee } from "../utils/transactionFilters";

export function EmployeesPage() {
  const {
    activeOutlet,
    updateOutlet,
    currentUser,
    employees,
    saveEmployee,
    createStaffAccount,
    attendances,
    attendanceUnlockRequests,
    dailyClosings,
    transactions,
    manualBonuses,
    monthlyBonusData,
    loadMonthlyEmployeeData,
    saveManualBonus,
    deleteManualBonus,
    transactionGate,
    clockAttendance,
    adminSaveManualAttendance,
    adminDeleteAttendance,
    requestAttendanceUnlock,
    reviewAttendanceUnlock,
    deleteAttendanceUnlock,
    closeTransactionsToday,
    cancelClosingToday,
    confirmActionPin,
    notify,
  } = usePos();

  const canManageStaff = isAdminRole(currentUser?.role);
  const [activeTab, setActiveTab] = useState<
    "staff" | "bonus" | "attendance" | "unlock" | "closing"
  >(canManageStaff ? "bonus" : "bonus");

  const [fullName, setFullName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [pinCode, setPinCode] = useState("3333");
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState("");
  const [createdInfo, setCreatedInfo] = useState<{
    name: string;
    email: string;
    password: string;
    role: string;
  } | null>(null);

  const [photoPreview, setPhotoPreview] = useState<string>("");
  const [gpsLabel, setGpsLabel] = useState("Belum diambil");
  const [gpsChecking, setGpsChecking] = useState(false);
  const [coords, setCoords] = useState<{ lat?: number; lng?: number }>({});
  const [attNote, setAttNote] = useState("");
  const [clockBusy, setClockBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const [unlockReason, setUnlockReason] = useState("");
  const [sendingUnlock, setSendingUnlock] = useState(false);

  const todayDateKey = getLocalDateKey();
  const [attDateFilter, setAttDateFilter] = useState(todayDateKey);
  const [manualEmpId, setManualEmpId] = useState("");
  const [manualDate, setManualDate] = useState(todayDateKey);
  const [manualTime, setManualTime] = useState("08:00");
  const [manualNote, setManualNote] = useState("");
  const [closingTarget, setClosingTarget] = useState<string>("global");
  const [closingNote, setClosingNote] = useState("");
  const [closingBusy, setClosingBusy] = useState(false);

  const [bonusMonthKey, setBonusMonthKey] = useState(() => getLocalMonthKey());
  const [bonusHistoryFilter, setBonusHistoryFilter] = useState<"month" | "today">("month");
  const [globalBonusPctInput, setGlobalBonusPctInput] = useState(
    String(activeOutlet.transactionBonusPercent ?? 1.5),
  );
  const [bonusModalOpen, setBonusModalOpen] = useState(false);
  const [editingBonusId, setEditingBonusId] = useState<string | null>(null);
  const [bonusKind, setBonusKind] = useState<ManualBonusKind>("add");
  const [bonusEmpId, setBonusEmpId] = useState("");
  const [bonusAmountInput, setBonusAmountInput] = useState("");
  const [bonusDateInput, setBonusDateInput] = useState(todayDateKey);
  const [bonusNoteInput, setBonusNoteInput] = useState("");
  const [rateEditEmpId, setRateEditEmpId] = useState<string | null>(null);
  const [rateEditPctInput, setRateEditPctInput] = useState("");
  const [expandedEmpTxId, setExpandedEmpTxId] = useState<string | null>(null);

  useEffect(() => {
    setGlobalBonusPctInput(String(activeOutlet.transactionBonusPercent ?? 1.5));
  }, [activeOutlet.transactionBonusPercent]);

  useEffect(() => {
    void loadMonthlyEmployeeData(bonusMonthKey);
  }, [bonusMonthKey, loadMonthlyEmployeeData]);

  useEffect(() => {
    if (!bonusEmpId && employees.length > 0) {
      const firstStaff = employees.find((e) => !isAdminRole(e.role)) || employees[0];
      if (firstStaff) setBonusEmpId(firstStaff.id);
    }
  }, [employees, bonusEmpId]);

  const mergedTransactions = useMemo(() => {
    const byId = new Map<string, (typeof transactions)[number]>();
    for (const t of monthlyBonusData.transactions) byId.set(t.id, t);
    for (const t of transactions) byId.set(t.id, t);
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [monthlyBonusData.transactions, transactions]);

  const mergedAttendances = useMemo(() => {
    const byId = new Map<string, (typeof attendances)[number]>();
    for (const a of monthlyBonusData.attendances) byId.set(a.id, a);
    for (const a of attendances) byId.set(a.id, a);
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [monthlyBonusData.attendances, attendances]);

  const globalBonusPercent = activeOutlet.transactionBonusPercent ?? 1.5;

  const mySelfSummary = useMemo(() => {
    if (!currentUser) return null;
    return buildEmployeeStatsSummary({
      employee: currentUser,
      transactions: mergedTransactions,
      attendances: mergedAttendances,
      manualBonuses,
      globalBonusPercent,
      monthKey: bonusMonthKey,
      todayKey: todayDateKey,
    });
  }, [
    currentUser,
    mergedTransactions,
    mergedAttendances,
    manualBonuses,
    globalBonusPercent,
    bonusMonthKey,
    todayDateKey,
  ]);

  const allEmployeeSummaries = useMemo(() => {
    return employees
      .map((emp) =>
        buildEmployeeStatsSummary({
          employee: emp,
          transactions: mergedTransactions,
          attendances: mergedAttendances,
          manualBonuses,
          globalBonusPercent,
          monthKey: bonusMonthKey,
          todayKey: todayDateKey,
        }),
      )
      .sort(
        (a, b) =>
          Number(isAdminRole(a.employee.role)) - Number(isAdminRole(b.employee.role)) ||
          b.monthRemainingBonusIdr - a.monthRemainingBonusIdr ||
          b.monthSalesIdr - a.monthSalesIdr ||
          a.employee.fullName.localeCompare(b.employee.fullName),
      );
  }, [
    employees,
    mergedTransactions,
    mergedAttendances,
    manualBonuses,
    globalBonusPercent,
    bonusMonthKey,
    todayDateKey,
  ]);

  const adminBonusTotals = useMemo(() => {
    return allEmployeeSummaries.reduce(
      (acc, r) => ({
        sales: acc.sales + r.monthSalesIdr,
        txCount: acc.txCount + r.monthTxCount,
        totalBonus: acc.totalBonus + r.monthTotalBonusIdr,
        withdrawn: acc.withdrawn + r.monthWithdrawnIdr,
        remaining: acc.remaining + r.monthRemainingBonusIdr,
      }),
      { sales: 0, txCount: 0, totalBonus: 0, withdrawn: 0, remaining: 0 },
    );
  }, [allEmployeeSummaries]);

  const filteredManualBonuses = useMemo(() => {
    return manualBonuses.filter((b) => {
      if (!canManageStaff && !doesManualBonusMatchEmployee(b, currentUser)) return false;
      if (bonusHistoryFilter === "today") {
        return (b.dateKey || "").slice(0, 10) === todayDateKey;
      }
      const mk = (b.monthKey || (b.dateKey || "").slice(0, 7)).slice(0, 7);
      return mk === bonusMonthKey;
    });
  }, [manualBonuses, canManageStaff, currentUser, bonusHistoryFilter, todayDateKey, bonusMonthKey]);

  const myRecentMonthTransactions = useMemo(() => {
    if (!currentUser) return [];
    return mergedTransactions.filter((t) => {
      if (t.status !== "paid") return false;
      if (!isTransactionOwnedByEmployee(t, currentUser)) return false;
      const d = new Date(t.createdAt);
      if (Number.isNaN(d.getTime())) return false;
      return getLocalDateKey(d).startsWith(bonusMonthKey);
    });
  }, [mergedTransactions, currentUser, bonusMonthKey]);

  const myOwnAttendances = useMemo(() => {
    if (!currentUser) return [];
    return attendances.filter((a) => doesRecordMatchEmployee(a, currentUser));
  }, [attendances, currentUser]);

  const myOwnUnlockRequests = useMemo(() => {
    if (!currentUser) return [];
    return attendanceUnlockRequests.filter((r) => doesRecordMatchEmployee(r, currentUser));
  }, [attendanceUnlockRequests, currentUser]);

  const openCreateBonusModal = (kind: ManualBonusKind) => {
    setEditingBonusId(null);
    setBonusKind(kind);
    setBonusAmountInput("");
    setBonusDateInput(todayDateKey);
    setBonusNoteInput("");
    if (!bonusEmpId && employees.length > 0) {
      const firstStaff = employees.find((e) => !isAdminRole(e.role)) || employees[0];
      if (firstStaff) setBonusEmpId(firstStaff.id);
    }
    setBonusModalOpen(true);
  };

  const openEditBonusModal = (row: ManualBonusRecord) => {
    setEditingBonusId(row.id);
    setBonusKind(row.kind);
    const matchedEmp = employees.find((e) => doesManualBonusMatchEmployee(row, e));
    if (matchedEmp) setBonusEmpId(matchedEmp.id);
    setBonusAmountInput(String(row.amountIdr));
    setBonusDateInput(row.dateKey || todayDateKey);
    setBonusNoteInput(row.note || "");
    setBonusModalOpen(true);
  };

  const handleSaveBonusModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === bonusEmpId);
    if (!targetEmp) return;
    const amt = Math.round(Number(bonusAmountInput || 0));
    if (!Number.isFinite(amt) || amt <= 0) {
      notify("warning", "Masukkan nominal bonus lebih dari Rp 0.");
      return;
    }
    const actionName =
      bonusKind === "subtract"
        ? "Kurangi bonus"
        : bonusKind === "withdraw"
          ? "Catat ambil bonus"
          : editingBonusId
            ? "Update bonus manual"
            : "Tambah bonus manual";
    if (!(await confirmActionPin(`${actionName} untuk ${targetEmp.fullName} (${formatRupiah(amt)})`))) {
      return;
    }
    const res = await saveManualBonus({
      id: editingBonusId || undefined,
      employeeId: targetEmp.id,
      employeeName: targetEmp.fullName,
      employeeEmail: targetEmp.email,
      kind: bonusKind,
      amountIdr: amt,
      note: bonusNoteInput,
      dateKey: bonusDateInput,
    });
    if (res.ok) {
      setBonusModalOpen(false);
    }
  };

  const handleSaveGlobalBonusPercent = async (e: React.FormEvent) => {
    e.preventDefault();
    const pct = Number(globalBonusPctInput);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      notify("warning", "Persentase bonus harus antara 0% sampai 100%.");
      return;
    }
    if (!(await confirmActionPin(`Ubah bonus transaksi global menjadi ${pct}%`))) return;
    await updateOutlet({ transactionBonusPercent: pct });
  };

  const handleSaveEmployeeBonusPercent = async (emp: (typeof employees)[number]) => {
    const pct = Number(rateEditPctInput);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      notify("warning", "Persentase bonus harus antara 0% sampai 100%.");
      return;
    }
    const label =
      pct === 0
        ? `Reset rate ${emp.fullName} mengikuti global (${globalBonusPercent}%)`
        : `Set rate bonus transaksi ${emp.fullName} ke ${pct}%`;
    if (!(await confirmActionPin(label))) return;
    await saveEmployee({
      ...emp,
      commissionBps: pct === 0 ? 0 : Math.round(pct * 100),
    });
    setRateEditEmpId(null);
  };

  const staffUsers = useMemo(
    () => employees.filter((e) => e.isActive && !isAdminRole(e.role)),
    [employees],
  );

  const selectedClosingEmp =
    closingTarget !== "global" ? staffUsers.find((e) => e.id === closingTarget) || null : null;

  const activeClosingForSelection = useMemo(() => {
    if (closingTarget === "global") {
      const globalRow = dailyClosings.find(
        (c) => c.isClosed && c.dateKey === todayDateKey && c.scope === "global",
      );
      return {
        isClosed: Boolean(globalRow),
        mode: globalRow ? ("global" as const) : ("none" as const),
        closing: globalRow || null,
      };
    }
    return getClosingStatusForUserToday({
      user: selectedClosingEmp,
      closings: dailyClosings,
    });
  }, [closingTarget, dailyClosings, todayDateKey, selectedClosingEmp]);

  const handleAdminCloseToday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (closingBusy) return;
    const label =
      closingTarget === "global"
        ? "Tutup transaksi SEMUA STAF (Closing Global) hari ini"
        : `Tutup transaksi untuk ${selectedClosingEmp?.fullName || "staf"}`;
    if (!(await confirmActionPin(label))) return;
    setClosingBusy(true);
    try {
      const res = await closeTransactionsToday({
        scope: closingTarget === "global" ? "global" : "user",
        targetEmployeeId: selectedClosingEmp?.id,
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
        : `Batal Closing untuk ${selectedClosingEmp?.fullName || "staf"}`;
    if (!(await confirmActionPin(label))) return;
    setClosingBusy(true);
    try {
      await cancelClosingToday({
        closingId: closing.id,
        targetEmployee: selectedClosingEmp,
      });
    } finally {
      setClosingBusy(false);
    }
  };

  useEffect(() => {
    if (!manualEmpId && employees.length > 0) {
      const firstStaff = employees.find((e) => !isAdminRole(e.role)) || employees[0];
      if (firstStaff) setManualEmpId(firstStaff.id);
    }
  }, [employees, manualEmpId]);

  const startSelfieCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
      }, 100);
    } catch {
      notify("warning", "Izin kamera tidak tersedia, absen tetap bisa dengan GPS.");
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      setPhotoPreview(canvas.toDataURL("image/jpeg", 0.7));
    }
    const stream = videoRef.current.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    setCameraActive(false);
  };

  const fetchGps = async () => {
    setGpsChecking(true);
    const res = await getDeviceGpsCoordinates();
    setCoords({ lat: res.lat, lng: res.lng });
    setGpsLabel(res.label);
    setGpsChecking(false);
    return res;
  };

  const gpsRadiusStatus = validateAttendanceLocation({
    lat: coords.lat,
    lng: coords.lng,
    officeLat: activeOutlet.officeLat,
    officeLng: activeOutlet.officeLng,
    radiusMeters: activeOutlet.attendanceRadiusM,
  });

  const handleClock = async (clockType: "in" | "out") => {
    if (clockBusy) return;
    setClockBusy(true);
    try {
      let lat = coords.lat;
      let lng = coords.lng;
      let label = gpsLabel;
      if (typeof lat !== "number" || typeof lng !== "number") {
        const gps = await fetchGps();
        lat = gps.lat;
        lng = gps.lng;
        label = gps.label;
      }
      const res = await clockAttendance({
        clockType,
        photoDataUrl: photoPreview,
        latitude: lat,
        longitude: lng,
        locationLabel: label,
        note: attNote,
      });
      if (res.ok) {
        setPhotoPreview("");
        setAttNote("");
      }
    } finally {
      setClockBusy(false);
    }
  };

  const handleSendUnlockFromEmployees = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingUnlock) return;
    setSendingUnlock(true);
    const fallbackReason = transactionGate.missedLock
      ? `Saya tidak absen ${formatDateKeyId(transactionGate.missedLock.missedDate)} (libur) dan ingin mulai kerja hari ini`
      : "Saya ingin membuka akses absen hari ini";
    const res = await requestAttendanceUnlock(unlockReason.trim() || fallbackReason);
    setSendingUnlock(false);
    if (res.ok) {
      setUnlockReason("");
    } else {
      notify("warning", res.message);
    }
  };

  const handleManualAttendanceSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === manualEmpId);
    if (!targetEmp) return;
    if (!(await confirmActionPin(`Tambah absen Masuk untuk ${targetEmp.fullName}`))) {
      return;
    }
    await adminSaveManualAttendance({
      employeeId: targetEmp.id,
      dateKey: manualDate,
      timeStr: manualTime,
      clockType: "in",
      note: manualNote,
    });
    setManualNote("");
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError("");
    setCreatedInfo(null);
    if (!fullName.trim() || !staffEmail.trim() || staffPassword.length < 6) {
      setStaffError("Nama, Email, dan Password awal minimal 6 karakter wajib diisi.");
      return;
    }
    if (!(await confirmActionPin(`Buat akun karyawan ${fullName.trim()}`))) return;
    setCreatingStaff(true);
    const cleanEmail = staffEmail.trim().toLowerCase();
    const res = await createStaffAccount({
      fullName: fullName.trim(),
      email: cleanEmail,
      password: staffPassword,
      phone: staffPhone.trim(),
      role,
      pinCode: pinCode || "1234",
    });
    setCreatingStaff(false);
    if (!res.ok) {
      setStaffError(res.error || "Gagal membuat akun staf");
      return;
    }
    setCreatedInfo({
      name: fullName.trim(),
      email: cleanEmail,
      password: staffPassword,
      role: ROLE_LABELS[role],
    });
    setFullName("");
    setStaffEmail("");
    setStaffPassword("");
    setStaffPhone("");
  };

  const pendingUnlockCount = useMemo(
    () => attendanceUnlockRequests.filter((r) => r.status === "pending").length,
    [attendanceUnlockRequests],
  );

  const filteredAttendances = useMemo(() => {
    if (!canManageStaff) return attendances;
    return attendances.filter((a) => {
      const d = new Date(a.createdAt);
      if (Number.isNaN(d.getTime())) return false;
      return getLocalDateKey(d) === attDateFilter;
    });
  }, [attendances, canManageStaff, attDateFilter]);

  const tabToRender = canManageStaff
    ? activeTab
    : activeTab === "attendance"
      ? "attendance"
      : "bonus";

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-bold text-text">
            {canManageStaff
              ? "Kelola Karyawan, Bonus & Absensi"
              : "Data Karyawan, Bonus & Absensi"}
          </h1>
          <p className="text-xs text-text-muted">
            {canManageStaff
              ? "Kelola akun staf, bonus transaksi & manual, absensi GPS, buka fitur, dan closing."
              : `Cek data kerja, bonus transaksi/manual, dan absen masuk radius ${activeOutlet.attendanceRadiusM}m.`}
          </p>
        </div>

        {canManageStaff ? (
          <div className="flex flex-wrap rounded-md border border-border bg-surface p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("bonus")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "bonus" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              1. Bonus &amp; Kinerja
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "staff" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              2. Staf ({employees.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("attendance")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "attendance" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              3. Absensi GPS
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("unlock")}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 ${
                tabToRender === "unlock" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              <span>4. Buka Fitur</span>
              {pendingUnlockCount > 0 && (
                <span className="rounded-pill bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingUnlockCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("closing")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "closing" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              5. Tutup Transaksi
            </button>
          </div>
        ) : (
          <div className="flex rounded-md border border-border bg-surface p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("bonus")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "bonus" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              1. Data &amp; Bonus Saya
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("attendance")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "attendance" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              2. Absensi GPS
            </button>
          </div>
        )}
      </div>

      {/* Tab Bonus & Data Karyawan (Karyawan melihat datanya sendiri; Admin melihat semua data & kelola bonus) */}
      {tabToRender === "bonus" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4 shadow-card">
            <div>
              <div className="flex items-center gap-2 font-bold text-text">
                <Award className="h-5 w-5 text-accent" />
                <span>
                  {canManageStaff
                    ? `Rekap & Bonus Karyawan (${formatMonthKeyId(bonusMonthKey)})`
                    : `Data Kerja & Bonus (${currentUser?.fullName || "Karyawan"})`}
                </span>
              </div>
              <p className="text-xs text-text-muted">
                Bonus Transaksi default {globalBonusPercent}% per transaksi lunas + Bonus Manual
                Admin.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={bonusMonthKey}
                onChange={(e) => e.target.value && setBonusMonthKey(e.target.value)}
                className="rounded-md border border-border-input bg-surface px-2.5 py-1.5 text-xs font-semibold"
              />
              <button
                type="button"
                disabled={monthlyBonusData.loading}
                onClick={() => void loadMonthlyEmployeeData(bonusMonthKey)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-text hover:border-accent"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-accent ${
                    monthlyBonusData.loading ? "animate-spin" : ""
                  }`}
                />
                <span>{monthlyBonusData.loading ? "Memuat..." : "Muat Ulang"}</span>
              </button>
            </div>
          </div>

          {!canManageStaff && mySelfSummary && (
            <div className="space-y-4">
              {/* Profil & Status Hari Ini Karyawan */}
              <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-text">{currentUser?.fullName}</div>
                    <div className="text-xs text-text-muted">
                      {ROLE_LABELS[currentUser?.role || "cashier"]}
                      {currentUser?.email ? ` · ${currentUser.email}` : ""}
                      {currentUser?.phone ? ` · ${currentUser.phone}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-pill bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-bold text-accent">
                      Rate Trx: {mySelfSummary.effectivePercent}%
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-pill bg-bg px-2.5 py-0.5 font-mono text-xs font-bold text-text">
                      <KeyRound className="h-3 w-3 text-text-muted" />
                      PIN {currentUser?.pinCode || "-"}
                    </span>
                    <span
                      className={`rounded-pill px-2.5 py-0.5 text-xs font-bold ${
                        transactionGate.clockInToday
                          ? "bg-emerald-50 text-success"
                          : "bg-amber-50 text-warning"
                      }`}
                    >
                      {transactionGate.clockInToday
                        ? `Absen ${new Date(transactionGate.clockInToday.createdAt).toLocaleTimeString(
                            "id-ID",
                            { hour: "2-digit", minute: "2-digit" },
                          )} WIB`
                        : "Belum Absen"}
                    </span>
                  </div>
                </div>
                {!transactionGate.clockInToday && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
                    <span className="text-amber-900">
                      Anda belum absen masuk hari ini. Absen dulu sebelum melakukan transaksi.
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("attendance")}
                      className="rounded-md bg-success px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Buka Absensi GPS
                    </button>
                  </div>
                )}
              </div>

              {/* Kartu Utama Bonus Bulan Ini (ala Rocky_Hijab) */}
              <div className="space-y-3 rounded-lg border border-accent/30 bg-surface p-5 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase text-text-muted">
                      Sisa Bonus Bulan {formatMonthKeyId(bonusMonthKey)}
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold text-accent">
                      {formatRupiah(mySelfSummary.monthRemainingBonusIdr)}
                    </div>
                    <div className="mt-1 text-xs text-text-muted">
                      Bonus terhitung{" "}
                      <b className="text-text">{formatRupiah(mySelfSummary.monthTotalBonusIdr)}</b>{" "}
                      · Sudah diambil{" "}
                      <b className="text-text">{formatRupiah(mySelfSummary.monthWithdrawnIdr)}</b>
                    </div>
                  </div>
                  <span className="rounded-pill bg-emerald-50 px-2.5 py-1 text-xs font-bold text-success">
                    Hadir {mySelfSummary.attendanceDaysMonth} Hari
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                  <div className="rounded-md bg-bg p-3">
                    <div className="text-text-muted">
                      Bonus Transaksi ({mySelfSummary.effectivePercent}%)
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold text-success">
                      {formatRupiah(mySelfSummary.monthTxBonusIdr)}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {mySelfSummary.monthTxCount} trx ({formatRupiah(mySelfSummary.monthSalesIdr)})
                    </div>
                  </div>
                  <div className="rounded-md bg-bg p-3">
                    <div className="text-text-muted">Bonus Manual</div>
                    <div
                      className={`mt-1 font-mono text-sm font-bold ${
                        mySelfSummary.monthManualNetIdr >= 0 ? "text-accent" : "text-danger"
                      }`}
                    >
                      {mySelfSummary.monthManualNetIdr >= 0 ? "+" : "-"}
                      {formatRupiah(Math.abs(mySelfSummary.monthManualNetIdr))}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      +{formatRupiah(mySelfSummary.monthManualAddIdr)} / -
                      {formatRupiah(mySelfSummary.monthManualSubtractIdr)}
                    </div>
                  </div>
                  <div className="rounded-md bg-bg p-3">
                    <div className="text-text-muted">Sudah Diambil</div>
                    <div className="mt-1 font-mono text-sm font-bold text-warning">
                      {formatRupiah(mySelfSummary.monthWithdrawnIdr)}
                    </div>
                    <div className="text-[11px] text-text-muted">Pencairan bulan ini</div>
                  </div>
                  <div className="rounded-md bg-bg p-3">
                    <div className="text-text-muted">Hari Ini ({formatDateKeyId(todayDateKey)})</div>
                    <div className="mt-1 font-mono text-sm font-bold text-text">
                      {formatRupiah(mySelfSummary.todayTotalBonusIdr)}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {mySelfSummary.todayTxCount} trx · {formatRupiah(mySelfSummary.todaySalesIdr)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Rincian Nota Bonus Transaksi Saya & Riwayat Bonus Manual Saya */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2.5 rounded-lg border border-border bg-surface p-4 shadow-card">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold text-text">
                      <Coins className="h-4 w-4 text-accent" />
                      <span>Rincian Bonus Transaksi Saya</span>
                    </div>
                    <span className="rounded-pill bg-bg px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                      {myRecentMonthTransactions.length} trx
                    </span>
                  </div>
                  {myRecentMonthTransactions.length === 0 ? (
                    <p className="rounded-md bg-bg p-4 text-center text-xs text-text-muted">
                      Belum ada transaksi lunas pada bulan ini.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-1.5 overflow-y-auto">
                      {myRecentMonthTransactions.slice(0, 50).map((tx) => {
                        const ratePct = Number(
                          (
                            resolveTransactionBonusRate(tx, currentUser, globalBonusPercent) * 100
                          ).toFixed(3),
                        );
                        const bonusVal = calculateTransactionBonusIdr(
                          tx,
                          currentUser,
                          globalBonusPercent,
                        );
                        return (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 rounded-md bg-bg px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-text">
                                {tx.invoiceNo}
                              </div>
                              <div className="text-[11px] text-text-muted">
                                {new Date(tx.createdAt).toLocaleString("id-ID")} · Omzet{" "}
                                {formatRupiah(tx.totalIdr)}
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="font-mono font-bold text-success">
                                +{formatRupiah(bonusVal)}
                              </div>
                              <div className="text-[10px] text-text-muted">{ratePct}%</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 rounded-lg border border-border bg-surface p-4 shadow-card">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold text-text">
                      <Wallet className="h-4 w-4 text-accent" />
                      <span>Riwayat Bonus Manual &amp; Pencairan</span>
                    </div>
                    <span className="rounded-pill bg-bg px-2 py-0.5 text-[11px] font-semibold text-text-muted">
                      {filteredManualBonuses.length} data
                    </span>
                  </div>
                  {filteredManualBonuses.length === 0 ? (
                    <p className="rounded-md bg-bg p-4 text-center text-xs text-text-muted">
                      Belum ada bonus manual atau pencairan pada bulan ini.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-1.5 overflow-y-auto">
                      {filteredManualBonuses.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-md bg-bg px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-text">
                              {b.kind === "add"
                                ? "Tambah Bonus Manual"
                                : b.kind === "subtract"
                                  ? "Pengurangan Bonus"
                                  : "Bonus Diambil"}
                            </div>
                            <div className="text-[11px] text-text-muted">
                              {formatDateKeyId(b.dateKey)} · {b.note || "-"}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono font-bold ${
                              b.kind === "add"
                                ? "text-success"
                                : b.kind === "subtract"
                                  ? "text-danger"
                                  : "text-warning"
                            }`}
                          >
                            {b.kind === "add" ? "+" : "-"}
                            {formatRupiah(b.amountIdr)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Riwayat Absensi & Pengajuan Buka Fitur Pribadi */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2 rounded-lg border border-border bg-surface p-4 shadow-card">
                  <div className="text-sm font-bold text-text">
                    Riwayat Absensi Saya ({myOwnAttendances.length})
                  </div>
                  {myOwnAttendances.length === 0 ? (
                    <p className="rounded-md bg-bg p-3 text-center text-xs text-text-muted">
                      Belum ada catatan absen masuk Anda.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {myOwnAttendances.slice(0, 15).map((a) => (
                        <div key={a.id} className="rounded-md bg-bg px-3 py-2 text-xs">
                          <div className="font-semibold text-text">Absen Masuk</div>
                          <div className="text-[11px] text-text-muted">
                            {new Date(a.createdAt).toLocaleString("id-ID")} · {a.locationLabel}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-surface p-4 shadow-card">
                  <div className="text-sm font-bold text-text">
                    Riwayat Buka Fitur Libur Saya ({myOwnUnlockRequests.length})
                  </div>
                  {myOwnUnlockRequests.length === 0 ? (
                    <p className="rounded-md bg-bg p-3 text-center text-xs text-text-muted">
                      Belum ada pengajuan buka fitur.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {myOwnUnlockRequests.slice(0, 10).map((req) => (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 rounded-md bg-bg px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-text">{req.reason}</div>
                            <div className="text-[11px] text-text-muted">
                              Libur {formatDateKeyId(req.missedDate)} →{" "}
                              {formatDateKeyId(req.targetDate)}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                              req.status === "approved"
                                ? "bg-emerald-50 text-success"
                                : req.status === "rejected"
                                  ? "bg-red-50 text-danger"
                                  : "bg-amber-100 text-warning"
                            }`}
                          >
                            {req.status === "approved"
                              ? "Dibuka"
                              : req.status === "rejected"
                                ? "Ditolak"
                                : "Menunggu"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {canManageStaff && (
            <div className="space-y-4">
              {/* Ringkasan Global Seluruh Karyawan */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-4 shadow-card sm:grid-cols-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-text-muted">
                    Omzet Bulan Ini
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-text">
                    {formatRupiah(adminBonusTotals.sales)}
                  </div>
                  <div className="text-[11px] text-text-muted">
                    {adminBonusTotals.txCount} transaksi lunas
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-text-muted">
                    Total Bonus Terhitung
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-success">
                    {formatRupiah(adminBonusTotals.totalBonus)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-text-muted">
                    Sudah Diambil
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-warning">
                    {formatRupiah(adminBonusTotals.withdrawn)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-text-muted">
                    Total Sisa Bonus
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-accent">
                    {formatRupiah(adminBonusTotals.remaining)}
                  </div>
                </div>
              </div>

              {/* Aksi Bonus Manual & Setting % Global */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface p-4 shadow-card sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => openCreateBonusModal("add")}
                    className="flex items-center justify-center gap-1.5 rounded-md bg-accent py-2.5 text-xs font-bold text-on-accent"
                  >
                    <PlusCircle className="h-4 w-4" />
                    <span>+ Tambah Bonus</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateBonusModal("subtract")}
                    className="flex items-center justify-center gap-1.5 rounded-md bg-danger py-2.5 text-xs font-bold text-white"
                  >
                    <MinusCircle className="h-4 w-4" />
                    <span>- Kurangi Bonus</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateBonusModal("withdraw")}
                    className="flex items-center justify-center gap-1.5 rounded-md bg-success py-2.5 text-xs font-bold text-white"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>Ambil Bonus</span>
                  </button>
                </div>

                <form
                  onSubmit={handleSaveGlobalBonusPercent}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-4 shadow-card"
                >
                  <div>
                    <div className="text-xs font-bold text-text">
                      Persentase Bonus Transaksi Global (%)
                    </div>
                    <div className="text-[11px] text-text-muted">
                      Dipakai jika karyawan belum disetel persentase khusus (default 1.5%).
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={globalBonusPctInput}
                      onChange={(e) => setGlobalBonusPctInput(e.target.value)}
                      className="w-24 rounded-md border border-border-input px-2.5 py-1.5 font-mono text-sm font-bold"
                    />
                    <button
                      type="submit"
                      className="rounded-md border border-accent bg-teal-50 px-3 py-1.5 text-xs font-bold text-accent"
                    >
                      Simpan %
                    </button>
                  </div>
                </form>
              </div>

              {/* Kartu Semua Karyawan */}
              <div className="space-y-3 rounded-lg border border-border bg-surface p-4 shadow-card">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-text">
                    Semua Data Karyawan ({allEmployeeSummaries.length})
                  </div>
                  <span className="text-[11px] text-text-muted">
                    Klik &quot;Ubah %&quot; untuk atur persen bonus per karyawan
                  </span>
                </div>
                <div className="space-y-3">
                  {allEmployeeSummaries.map((row) => {
                    const emp = row.employee;
                    const isExpanded = expandedEmpTxId === emp.id;
                    const empTxs = isExpanded
                      ? mergedTransactions.filter((t) => {
                          if (t.status !== "paid") return false;
                          if (!isTransactionOwnedByEmployee(t, emp)) return false;
                          const d = new Date(t.createdAt);
                          return !Number.isNaN(d.getTime()) && getLocalDateKey(d).startsWith(bonusMonthKey);
                        })
                      : [];
                    return (
                      <div key={emp.id} className="rounded-md border border-border bg-bg p-3.5 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-text">{emp.fullName}</span>
                              <span className="rounded-pill bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-accent">
                                {ROLE_LABELS[emp.role]}
                              </span>
                              <span
                                className={`rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                                  row.attendedToday
                                    ? "bg-emerald-100 text-success"
                                    : "bg-amber-100 text-warning"
                                }`}
                              >
                                {row.attendedToday ? "Hadir Hari Ini" : "Belum Absen Hari Ini"}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-text-muted">
                              Hadir {row.attendanceDaysMonth} hari · {row.monthTxCount} trx (
                              {formatRupiah(row.monthSalesIdr)}) · PIN {emp.pinCode}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {rateEditEmpId === emp.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  max={100}
                                  value={rateEditPctInput}
                                  onChange={(e) => setRateEditPctInput(e.target.value)}
                                  placeholder="0=Global"
                                  className="w-20 rounded-md border border-border-input bg-surface px-2 py-1 font-mono text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEmployeeBonusPercent(emp)}
                                  className="rounded-md bg-accent px-2 py-1 text-[11px] font-bold text-on-accent"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRateEditEmpId(null)}
                                  className="rounded-md border border-border bg-surface px-2 py-1 text-[11px]"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setRateEditEmpId(emp.id);
                                  setRateEditPctInput(
                                    emp.commissionBps > 0
                                      ? String(Number((emp.commissionBps / 100).toFixed(3)))
                                      : "0",
                                  );
                                }}
                                className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-accent hover:border-accent"
                              >
                                Trx {row.effectivePercent}%{" "}
                                {emp.commissionBps > 0 ? "(Khusus)" : "(Global)"} · Ubah %
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedEmpTxId(isExpanded ? null : emp.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-text"
                            >
                              <span>Rincian Trx</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <div className="rounded-md bg-surface p-2">
                            <div className="text-[10px] text-text-muted">Bonus Transaksi</div>
                            <div className="font-mono font-bold text-success">
                              {formatRupiah(row.monthTxBonusIdr)}
                            </div>
                          </div>
                          <div className="rounded-md bg-surface p-2">
                            <div className="text-[10px] text-text-muted">Bonus Manual</div>
                            <div
                              className={`font-mono font-bold ${
                                row.monthManualNetIdr >= 0 ? "text-text" : "text-danger"
                              }`}
                            >
                              {row.monthManualNetIdr >= 0 ? "+" : "-"}
                              {formatRupiah(Math.abs(row.monthManualNetIdr))}
                            </div>
                          </div>
                          <div className="rounded-md bg-surface p-2">
                            <div className="text-[10px] text-text-muted">Sudah Diambil</div>
                            <div className="font-mono font-bold text-warning">
                              {formatRupiah(row.monthWithdrawnIdr)}
                            </div>
                          </div>
                          <div className="rounded-md bg-surface p-2">
                            <div className="text-[10px] text-text-muted">Sisa Bonus</div>
                            <div className="font-mono font-bold text-accent">
                              {formatRupiah(row.monthRemainingBonusIdr)}
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-2.5 max-h-48 space-y-1 overflow-y-auto border-t border-border pt-2">
                            {empTxs.length === 0 ? (
                              <div className="text-[11px] text-text-muted">
                                Belum ada transaksi bulan ini.
                              </div>
                            ) : (
                              empTxs.slice(0, 30).map((tx) => (
                                <div
                                  key={tx.id}
                                  className="flex items-center justify-between rounded bg-surface px-2.5 py-1.5 text-[11px]"
                                >
                                  <span>
                                    <b className="font-mono">{tx.invoiceNo}</b> ·{" "}
                                    {new Date(tx.createdAt).toLocaleDateString("id-ID")} ·{" "}
                                    {formatRupiah(tx.totalIdr)}
                                  </span>
                                  <span className="font-mono font-bold text-success">
                                    +
                                    {formatRupiah(
                                      calculateTransactionBonusIdr(tx, emp, globalBonusPercent),
                                    )}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Riwayat Bonus Manual & Pencairan (Admin Filter Bulan/Hari Ini + Edit/Hapus) */}
              <div className="space-y-3 rounded-lg border border-border bg-surface p-4 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-text">
                      Riwayat Bonus Manual &amp; Ambil Bonus
                    </div>
                    <div className="text-xs text-text-muted">
                      Tambah/kurangi bonus manual dan catatan ambil bonus (perlu PIN Admin).
                    </div>
                  </div>
                  <div className="flex rounded-md border border-border bg-bg p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setBonusHistoryFilter("month")}
                      className={`rounded-sm px-3 py-1 ${
                        bonusHistoryFilter === "month"
                          ? "bg-accent text-on-accent"
                          : "text-text-muted"
                      }`}
                    >
                      Bulan Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => setBonusHistoryFilter("today")}
                      className={`rounded-sm px-3 py-1 ${
                        bonusHistoryFilter === "today"
                          ? "bg-accent text-on-accent"
                          : "text-text-muted"
                      }`}
                    >
                      Hari Ini
                    </button>
                  </div>
                </div>

                {filteredManualBonuses.length === 0 ? (
                  <p className="rounded-md bg-bg p-4 text-center text-xs text-text-muted">
                    Belum ada riwayat bonus manual untuk filter ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {filteredManualBonuses.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-bg px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-text">{b.employeeName}</span>
                            <span
                              className={`rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                                b.kind === "add"
                                  ? "bg-emerald-100 text-success"
                                  : b.kind === "subtract"
                                    ? "bg-red-100 text-danger"
                                    : "bg-amber-100 text-warning"
                              }`}
                            >
                              {b.kind === "add"
                                ? "Tambah"
                                : b.kind === "subtract"
                                  ? "Kurangi"
                                  : "Diambil"}
                            </span>
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {formatDateKeyId(b.dateKey)} · {b.note || "-"} · oleh {b.createdBy}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-sm font-bold ${
                              b.kind === "add"
                                ? "text-success"
                                : b.kind === "subtract"
                                  ? "text-danger"
                                  : "text-warning"
                            }`}
                          >
                            {b.kind === "add" ? "+" : "-"}
                            {formatRupiah(b.amountIdr)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditBonusModal(b)}
                            className="rounded-md border border-border bg-surface p-1.5 text-accent hover:border-accent"
                            title="Edit bonus"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (
                                !(await confirmActionPin(
                                  `Hapus riwayat bonus ${b.employeeName} (${formatRupiah(
                                    b.amountIdr,
                                  )})`,
                                ))
                              ) {
                                return;
                              }
                              await deleteManualBonus(b.id);
                            }}
                            className="rounded-md border border-red-200 bg-red-50 p-1.5 text-danger hover:bg-red-100"
                            title="Hapus bonus"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Tambah & Daftar Staf (Khusus Owner / Manager - langsung tampil paling atas!) */}
      {canManageStaff && tabToRender === "staff" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2 font-bold text-text">
              <Shield className="h-5 w-5 text-accent" />
              <span>Tambah Karyawan Baru</span>
            </div>

            <div className="rounded-md bg-bg p-3 text-xs text-text-muted">
              Isi form di bawah ini untuk membuatkan akun login HP karyawan. Setelah disimpan,
              karyawan tinggal login memakai <b>Email &amp; Password</b> tersebut di HP-nya.
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">
                  Nama Lengkap Karyawan
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Kasir 1"
                  className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">
                  Jabatan / Role Akses Menu
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-md border border-border-input px-3 py-2 text-sm font-medium"
                >
                  <option value="cashier">Kasir (Hanya Kasir, Riwayat, Absen, Pelanggan)</option>
                  <option value="warehouse">Gudang (Hanya Produk, Stok Opname, Supplier)</option>
                  <option value="manager">Manager (Semua Fitur Toko)</option>
                  <option value="owner">Owner (Akses Penuh)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    Email Login Karyawan
                  </label>
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="kasir1@tokoku.com"
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    Password Awal (Min 6)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    No WhatsApp (Opsional)
                  </label>
                  <input
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="0812..."
                    className="w-full rounded-md border border-border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    PIN Kasir (4-6 digit)
                  </label>
                  <input
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="3333"
                    className="w-full rounded-md border border-border px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              {staffError && <p className="text-xs font-medium text-danger">{staffError}</p>}

              <button
                type="submit"
                disabled={creatingStaff}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{creatingStaff ? "Sedang Membuat Akun..." : "Simpan & Buat Akun Karyawan"}</span>
              </button>
            </form>

            {createdInfo && (
              <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs text-success">
                <div className="mb-1 flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Akun {createdInfo.name} ({createdInfo.role}) siap digunakan!</span>
                </div>
                <p>Berikan detail login ini ke HP karyawan tersebut:</p>
                <div className="mt-1 font-mono text-text">
                  Email: <b>{createdInfo.email}</b> | Password: <b>{createdInfo.password}</b>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="font-bold text-text">Daftar Staf Aktif ({employees.length})</div>
            <div className="divide-y divide-border rounded-md border border-border">
              {employees.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-text">{e.fullName}</span>
                      {!e.isActive && (
                        <span className="rounded-pill bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-danger">
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-text-muted">
                      <span className="font-semibold text-accent">{ROLE_LABELS[e.role]}</span>
                      {e.email ? ` | ${e.email}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-pill bg-bg px-2.5 py-1 font-mono text-xs font-bold text-text">
                      <KeyRound className="h-3 w-3 text-text-muted" />
                      {e.pinCode}
                    </span>
                    {e.id !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          const label = `${e.isActive ? "Nonaktifkan" : "Aktifkan"} karyawan ${e.fullName}`;
                          if (!(await confirmActionPin(label))) return;
                          await saveEmployee({ ...e, isActive: !e.isActive });
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                          e.isActive
                            ? "border-red-200 text-danger hover:bg-red-50"
                            : "border-emerald-200 text-success hover:bg-emerald-50"
                        }`}
                      >
                        {e.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Absensi GPS & Manual Admin */}
      {tabToRender === "attendance" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-text">
                <UserCheck className="h-5 w-5 text-accent" />
                <span>Absensi ({currentUser?.fullName})</span>
              </div>
              <span
                className={`rounded-pill px-2.5 py-0.5 text-[11px] font-bold ${
                  transactionGate.clockInToday
                    ? "bg-emerald-50 text-success"
                    : transactionGate.missedLock
                      ? "bg-red-50 text-danger"
                      : "bg-amber-50 text-warning"
                }`}
              >
                {transactionGate.clockInToday
                  ? `Masuk ${new Date(transactionGate.clockInToday.createdAt).toLocaleTimeString(
                      "id-ID",
                      { hour: "2-digit", minute: "2-digit" },
                    )}`
                  : transactionGate.missedLock
                    ? "Terkunci"
                    : "Belum Absen"}
              </span>
            </div>

            {transactionGate.missedLock && (
              <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs">
                <div className="flex items-start gap-2">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <div>
                    <div className="font-bold text-amber-900">Akses Absen Terkunci</div>
                    <div className="text-amber-800">
                      Tidak ada absen tanggal{" "}
                      <b>{formatDateKeyId(transactionGate.missedLock.missedDate)}</b> (libur).
                      Minta buka fitur ke Admin terlebih dahulu.
                    </div>
                  </div>
                </div>
                {transactionGate.missedLock.pendingRequest ? (
                  <div className="rounded-md border border-amber-200 bg-surface px-2.5 py-1.5 text-[11px] text-amber-800">
                    Menunggu persetujuan Admin:{" "}
                    <b>{transactionGate.missedLock.pendingRequest.reason}</b>
                  </div>
                ) : (
                  <form onSubmit={handleSendUnlockFromEmployees} className="space-y-2">
                    <input
                      value={unlockReason}
                      onChange={(e) => setUnlockReason(e.target.value)}
                      placeholder={`Saya tidak absen ${formatDateKeyId(
                        transactionGate.missedLock.missedDate,
                      )} (libur) dan ingin masuk hari ini`}
                      className="w-full rounded-md border border-border-input bg-surface px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sendingUnlock}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-600 py-2 text-xs font-bold text-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{sendingUnlock ? "Mengirim..." : "Minta Buka Fitur ke Admin"}</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void fetchGps()}
                disabled={gpsChecking}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-2 text-xs font-semibold text-accent hover:border-accent"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${gpsChecking ? "animate-spin" : ""}`} />
                <span>{gpsChecking ? "Mengecek GPS..." : "Cek Lokasi GPS"}</span>
              </button>
              <button
                type="button"
                onClick={startSelfieCamera}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-2 text-xs font-semibold"
              >
                <Camera className="h-4 w-4 text-accent" />
                <span>Selfie (Opsional)</span>
              </button>
            </div>

            {cameraActive && (
              <div className="space-y-2">
                <video ref={videoRef} className="h-44 w-full rounded-md bg-black object-cover" />
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="w-full rounded-md bg-accent py-2 text-xs font-bold text-on-accent"
                >
                  Ambil Foto Selfie
                </button>
              </div>
            )}

            {photoPreview && (
              <img
                src={photoPreview}
                alt="Foto absensi"
                className="h-32 w-40 rounded-md border border-border object-cover"
              />
            )}

            <div className="space-y-1 rounded-md bg-bg px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">Status Radius Kantor:</span>
                <span
                  className={`font-mono font-bold ${
                    typeof coords.lat !== "number"
                      ? "text-text-muted"
                      : gpsRadiusStatus.ok
                        ? "text-success"
                        : "text-danger"
                  }`}
                >
                  {typeof coords.lat === "number" ? gpsRadiusStatus.message : gpsLabel}
                </span>
              </div>
              <div className="text-[10px] text-text-muted">
                Titik kantor: <span className="font-mono">{activeOutlet.officeLat}, {activeOutlet.officeLng}</span> (maks{" "}
                <span className="font-mono">{activeOutlet.attendanceRadiusM}m</span>)
              </div>
            </div>

            <input
              value={attNote}
              onChange={(e) => setAttNote(e.target.value)}
              placeholder="Catatan absensi (opsional)"
              className="w-full rounded-md border border-border px-3 py-2 text-sm"
            />

            <button
              type="button"
              disabled={clockBusy || Boolean(transactionGate.missedLock)}
              onClick={() => void handleClock("in")}
              className="w-full rounded-md bg-success py-2.5 text-sm font-bold text-white disabled:opacity-45"
            >
              {clockBusy ? "Memproses..." : "Absen Masuk"}
            </button>

            {!canManageStaff && myOwnAttendances.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
                <div className="text-xs font-bold uppercase text-text-muted">
                  Log Absensi Saya
                </div>
                {myOwnAttendances.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-md bg-bg p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-text">
                        {a.employeeName} (Masuk)
                      </div>
                      <div className="text-[11px] text-text-muted">
                        {new Date(a.createdAt).toLocaleString("id-ID")} | {a.locationLabel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {canManageStaff && (
            <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center gap-2 font-bold text-text">
                <MapPin className="h-5 w-5 text-accent" />
                <span>Input &amp; Kelola Absen Manual (Admin)</span>
              </div>

              <form onSubmit={handleManualAttendanceSave} className="space-y-2.5 rounded-md bg-bg p-3 text-xs">
                <div>
                  <select
                    value={manualEmpId}
                    onChange={(e) => setManualEmpId(e.target.value)}
                    className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-xs font-medium"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({ROLE_LABELS[emp.role]}) - Absen Masuk
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="rounded-md border border-border bg-surface px-2.5 py-2 text-xs"
                  />
                  <input
                    type="time"
                    value={manualTime}
                    onChange={(e) => setManualTime(e.target.value)}
                    className="rounded-md border border-border bg-surface px-2.5 py-2 text-xs"
                  />
                </div>
                <input
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Catatan absen manual (opsional)"
                  className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-accent py-2 text-xs font-bold text-on-accent"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Simpan Absen Manual</span>
                </button>
              </form>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-text-muted">
                    Log Absen Tanggal {formatDateKeyId(attDateFilter)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={attDateFilter}
                      onChange={(e) => setAttDateFilter(e.target.value)}
                      className="rounded-md border border-border bg-bg px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setAttDateFilter(todayDateKey)}
                      className="rounded-md border border-border bg-bg px-2 py-1 text-xs font-semibold"
                    >
                      Hari Ini
                    </button>
                  </div>
                </div>

                {filteredAttendances.length === 0 ? (
                  <p className="rounded-md bg-bg p-3 text-center text-xs text-text-muted">
                    Belum ada absen pada tanggal ini.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {filteredAttendances.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 rounded-md bg-bg p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-text">
                            {a.employeeName} ({a.clockType === "in" ? "Masuk" : "Pulang"})
                          </div>
                          <div className="truncate text-[11px] text-text-muted">
                            {new Date(a.createdAt).toLocaleTimeString("id-ID", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            WIB | {a.locationLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              !(await confirmActionPin(
                                `Hapus absen ${a.employeeName} (${formatDateKeyId(attDateFilter)})`,
                              ))
                            ) {
                              return;
                            }
                            await adminDeleteAttendance(a.id);
                          }}
                          className="shrink-0 rounded-md border border-red-200 bg-red-50 p-1.5 text-danger hover:bg-red-100"
                          title="Hapus absen"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Permohonan Buka Fitur (Jika Kemarin Libur - Khusus Admin) */}
      {canManageStaff && tabToRender === "unlock" && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-surface p-4 text-center shadow-card">
            <div>
              <div className="text-[11px] font-semibold uppercase text-text-muted">Menunggu</div>
              <div className="mt-1 font-mono text-xl font-bold text-warning">
                {attendanceUnlockRequests.filter((r) => r.status === "pending").length}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-text-muted">Dibuka</div>
              <div className="mt-1 font-mono text-xl font-bold text-success">
                {attendanceUnlockRequests.filter((r) => r.status === "approved").length}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-text-muted">Ditolak</div>
              <div className="mt-1 font-mono text-xl font-bold text-danger">
                {attendanceUnlockRequests.filter((r) => r.status === "rejected").length}
              </div>
            </div>
          </div>

          {attendanceUnlockRequests.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-text-muted">
              Belum ada permohonan buka fitur dari karyawan.
            </div>
          ) : (
            <div className="space-y-2.5">
              {attendanceUnlockRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 shadow-card"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Unlock className="h-4 w-4 text-accent" />
                      <span className="font-bold text-text">{req.employeeName}</span>
                      <span
                        className={`rounded-pill px-2 py-0.5 text-[10px] font-bold ${
                          req.status === "approved"
                            ? "bg-emerald-50 text-success"
                            : req.status === "rejected"
                              ? "bg-red-50 text-danger"
                              : "bg-amber-100 text-warning"
                        }`}
                      >
                        {req.status === "approved"
                          ? "Dibuka"
                          : req.status === "rejected"
                            ? "Ditolak"
                            : "Menunggu Admin"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-text-muted">
                      Tidak absen tanggal <b>{formatDateKeyId(req.missedDate)}</b> → untuk kerja{" "}
                      <b>{formatDateKeyId(req.targetDate)}</b>
                    </div>
                    <div className="mt-0.5 text-xs text-text">Alasan: {req.reason}</div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {req.status === "pending" && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              !(await confirmActionPin(
                                `Setujui buka fitur untuk ${req.employeeName}`,
                              ))
                            ) {
                              return;
                            }
                            await reviewAttendanceUnlock(req.id, "approved");
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-success px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Setujui</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              !(await confirmActionPin(
                                `Tolak permohonan buka fitur ${req.employeeName}`,
                              ))
                            ) {
                              return;
                            }
                            await reviewAttendanceUnlock(req.id, "rejected");
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-danger"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Tolak</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (
                          !(await confirmActionPin(
                            `Hapus riwayat buka fitur ${req.employeeName}`,
                          ))
                        ) {
                          return;
                        }
                        await deleteAttendanceUnlock(req.id);
                      }}
                      className="rounded-md border border-border bg-bg p-1.5 text-text-muted hover:text-danger"
                      title="Hapus riwayat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Tutup Transaksi Harian / Closing Admin */}
      {canManageStaff && tabToRender === "closing" && (
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-bold text-text">
                <Lock className="h-5 w-5 text-danger" />
                <span>Tutup Transaksi Hari Ini (Closing Admin)</span>
              </div>
              <p className="mt-0.5 text-xs text-text-muted">
                Tanggal {formatDateKeyId(todayDateKey)}. Closing mengunci transaksi staff (bisa pilih
                Semua Staff / Global atau Per User).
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
                  const att = getClockInOnDate(attendances, emp, todayDateKey);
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
              placeholder="Catatan penutupan transaksi (opsional)"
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
                Status Staf Hari Ini ({formatDateKeyId(todayDateKey)})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {staffUsers.map((emp) => {
                  const st = getClosingStatusForUserToday({ user: emp, closings: dailyClosings });
                  const att = getClockInOnDate(attendances, emp, todayDateKey);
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

      {/* Modal Input / Edit Bonus Manual & Ambil Bonus */}
      {canManageStaff && bonusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveBonusModal}
            className="w-full max-w-md space-y-3 rounded-lg bg-surface p-5 shadow-pop"
          >
            <div className="flex items-center justify-between">
              <div className="font-bold text-text">
                {editingBonusId
                  ? "Edit Riwayat Bonus"
                  : bonusKind === "subtract"
                    ? "Kurangi Bonus Karyawan"
                    : bonusKind === "withdraw"
                      ? "Catat Ambil Bonus Karyawan"
                      : "Tambah Bonus Manual"}
              </div>
              <button
                type="button"
                onClick={() => setBonusModalOpen(false)}
                className="rounded p-1 text-text-muted hover:text-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Karyawan</label>
              <select
                value={bonusEmpId}
                onChange={(e) => setBonusEmpId(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm font-medium"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({ROLE_LABELS[emp.role]})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Jenis</label>
                <select
                  value={bonusKind}
                  onChange={(e) => setBonusKind(e.target.value as ManualBonusKind)}
                  className="w-full rounded-md border border-border-input px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="add">Tambah Bonus (+)</option>
                  <option value="subtract">Kurangi Bonus (-)</option>
                  <option value="withdraw">Ambil Bonus</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Tanggal</label>
                <input
                  type="date"
                  value={bonusDateInput}
                  onChange={(e) => setBonusDateInput(e.target.value)}
                  className="w-full rounded-md border border-border-input px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Nominal (Rp)
              </label>
              <input
                type="number"
                required
                min={1}
                value={bonusAmountInput}
                onChange={(e) => setBonusAmountInput(e.target.value)}
                placeholder="Contoh: 25000"
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-base font-bold"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Catatan / Keterangan
              </label>
              <input
                value={bonusNoteInput}
                onChange={(e) => setBonusNoteInput(e.target.value)}
                placeholder="Contoh: Bonus kerajinan / ambil bonus sebagian"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBonusModalOpen(false)}
                className="flex-1 rounded-md border border-border py-2.5 text-sm font-semibold text-text"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
              >
                Simpan (PIN)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
