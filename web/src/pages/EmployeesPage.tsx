import React, { useRef, useState } from "react";
import { Camera, CheckCircle2, KeyRound, MapPin, Plus, Shield, UserCheck } from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import type { UserRole } from "../types/pos";
import { isAdminRole, ROLE_LABELS } from "../utils/roles";

export function EmployeesPage() {
  const {
    currentUser,
    employees,
    saveEmployee,
    createStaffAccount,
    attendances,
    clockAttendance,
    confirmActionPin,
    notify,
  } = usePos();

  const canManageStaff = isAdminRole(currentUser?.role);
  const [activeTab, setActiveTab] = useState<"staff" | "attendance">(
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
  const [coords, setCoords] = useState<{ lat?: number; lng?: number }>({});
  const [attNote, setAttNote] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);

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
    const res = await getDeviceGpsCoordinates();
    setCoords({ lat: res.lat, lng: res.lng });
    setGpsLabel(res.label);
  };

  const handleClock = async (clockType: "in" | "out") => {
    let lat = coords.lat;
    let lng = coords.lng;
    let label = gpsLabel;
    if (!lat) {
      const gps = await getDeviceGpsCoordinates();
      lat = gps.lat;
      lng = gps.lng;
      label = gps.label;
      setGpsLabel(label);
    }
    await clockAttendance({
      clockType,
      photoDataUrl: photoPreview,
      latitude: lat,
      longitude: lng,
      locationLabel: label,
      note: attNote,
    });
    setPhotoPreview("");
    setAttNote("");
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

  const tabToRender = canManageStaff ? activeTab : "attendance";

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-bold text-text">
            {canManageStaff ? "Kelola Karyawan & Absensi" : "Absensi Karyawan"}
          </h1>
          <p className="text-xs text-text-muted">
            {canManageStaff
              ? "Tambahkan akun login HP karyawan sesuai jabatan (Kasir / Gudang / Manager) dalam 1 database."
              : "Catat kehadiran masuk & pulang dengan kamera dan koordinat GPS."}
          </p>
        </div>

        {canManageStaff && (
          <div className="inline-flex rounded-md border border-border bg-surface p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "staff" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              1. Tambah &amp; Daftar Staf ({employees.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("attendance")}
              className={`rounded-sm px-3 py-1.5 ${
                tabToRender === "attendance" ? "bg-accent text-on-accent" : "text-text-muted"
              }`}
            >
              2. Absensi Foto + GPS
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
                  <option value="cashier">Kasir (Hanya Kasir, Riwayat, Shift, Pelanggan)</option>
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

      {/* Tab 2: Absensi Kamera & GPS */}
      {tabToRender === "attendance" && (
        <div className="max-w-xl space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center gap-2 font-bold text-text">
            <UserCheck className="h-5 w-5 text-accent" />
            <span>Absensi ({currentUser?.fullName})</span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={startSelfieCamera}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-2 text-xs font-semibold"
            >
              <Camera className="h-4 w-4 text-accent" />
              <span>Buka Kamera Selfie</span>
            </button>
            <button
              type="button"
              onClick={fetchGps}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-2 text-xs font-semibold"
            >
              <MapPin className="h-4 w-4 text-accent" />
              <span>Ambil Lokasi GPS</span>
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

          <div className="rounded-md bg-bg px-3 py-2 text-xs text-text-muted">
            Koordinat GPS: <span className="font-mono font-semibold text-text">{gpsLabel}</span>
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
              onClick={() => handleClock("in")}
              className="rounded-md bg-success py-2.5 text-sm font-bold text-white"
            >
              Absen Masuk
            </button>
            <button
              type="button"
              onClick={() => handleClock("out")}
              className="rounded-md bg-slate-700 py-2.5 text-sm font-bold text-white"
            >
              Absen Pulang
            </button>
          </div>

          {attendances.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="text-xs font-bold uppercase text-text-muted">Log Absensi Terbaru</div>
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
                  {a.photoDataUrl && (
                    <img
                      src={a.photoDataUrl}
                      alt="Selfie"
                      className="h-9 w-9 rounded-sm object-cover"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
