import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import type { UserRole } from "../types/pos";
import {
  formatDateKeyId,
  getClockInOnDate,
  getClosingStatusForUserToday,
  getLocalDateKey,
  validateAttendanceLocation,
} from "../utils/attendancePolicy";
import { isAdminRole, ROLE_LABELS } from "../utils/roles";

export function EmployeesPage() {
  const {
    activeOutlet,
    currentUser,
    employees,
    saveEmployee,
    createStaffAccount,
    attendances,
    attendanceUnlockRequests,
    dailyClosings,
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
  const [activeTab, setActiveTab] = useState<"staff" | "attendance" | "unlock" | "closing">(
    canManageStaff ? "staff" : "attendance",
  );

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
  const [manualClockType, setManualClockType] = useState<"in" | "out">("in");
  const [manualNote, setManualNote] = useState("");
  const [closingTarget, setClosingTarget] = useState<string>("global");
  const [closingNote, setClosingNote] = useState("");
  const [closingBusy, setClosingBusy] = useState(false);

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
    if (
      !(await confirmActionPin(
        `Tambah absen ${manualClockType === "in" ? "Masuk" : "Pulang"} untuk ${targetEmp.fullName}`,
      ))
    ) {
      return;
    }
    await adminSaveManualAttendance({
      employeeId: targetEmp.id,
      dateKey: manualDate,
      timeStr: manualTime,
      clockType: manualClockType,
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

  const tabToRender = canManageStaff ? activeTab : "attendance";

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-bold text-text">
            {canManageStaff
              ? "Kelola Karyawan, Absensi & Tutup Transaksi"
              : "Absensi Karyawan"}
          </h1>
          <p className="text-xs text-text-muted">
            {canManageStaff
              ? "Kelola akun staf, pantau/input absensi GPS, setujui buka fitur, dan closing transaksi."
              : `Absen masuk wajib dalam radius ${activeOutlet.attendanceRadiusM}m dari titik kantor.`}
          </p>
        </div>

        {canManageStaff && (
          <div className="flex flex-wrap rounded-md border border-border bg-surface p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "staff" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              1. Staf ({employees.length})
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
            <button
              type="button"
              onClick={() => setActiveTab("unlock")}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 ${
                tabToRender === "unlock" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              <span>3. Buka Fitur</span>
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
              4. Tutup Transaksi
            </button>
          </div>
        )}
      </div>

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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={clockBusy || Boolean(transactionGate.missedLock)}
                onClick={() => void handleClock("in")}
                className="rounded-md bg-success py-2.5 text-sm font-bold text-white disabled:opacity-45"
              >
                {clockBusy ? "Memproses..." : "Absen Masuk"}
              </button>
              <button
                type="button"
                disabled={clockBusy}
                onClick={() => void handleClock("out")}
                className="rounded-md bg-slate-700 py-2.5 text-sm font-bold text-white disabled:opacity-45"
              >
                Absen Pulang
              </button>
            </div>

            {!canManageStaff && attendances.length > 0 && (
              <div className="space-y-2 border-t border-border pt-3">
                <div className="text-xs font-bold uppercase text-text-muted">
                  Log Absensi Terbaru
                </div>
                {attendances.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-md bg-bg p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-text">
                        {a.employeeName} ({a.clockType === "in" ? "Masuk" : "Pulang"})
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
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={manualEmpId}
                    onChange={(e) => setManualEmpId(e.target.value)}
                    className="rounded-md border border-border bg-surface px-2.5 py-2 text-xs font-medium"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({ROLE_LABELS[emp.role]})
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualClockType}
                    onChange={(e) => setManualClockType(e.target.value as "in" | "out")}
                    className="rounded-md border border-border bg-surface px-2.5 py-2 text-xs font-medium"
                  >
                    <option value="in">Absen Masuk</option>
                    <option value="out">Absen Pulang</option>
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
    </div>
  );
}
