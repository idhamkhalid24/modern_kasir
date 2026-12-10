import React, { useRef, useState } from "react";
import { Camera, KeyRound, MapPin, Plus, Shield, UserCheck } from "lucide-react";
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
    notify,
  } = usePos();

  const canManageStaff = isAdminRole(currentUser?.role);

  const [fullName, setFullName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [pinCode, setPinCode] = useState("3333");
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState("");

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
    if (!fullName.trim() || !staffEmail.trim() || staffPassword.length < 6) {
      setStaffError("Nama, Email, dan Password awal minimal 6 karakter wajib diisi.");
      return;
    }
    setCreatingStaff(true);
    const res = await createStaffAccount({
      fullName: fullName.trim(),
      email: staffEmail.trim().toLowerCase(),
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
    setFullName("");
    setStaffEmail("");
    setStaffPassword("");
    setStaffPhone("");
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">
          {canManageStaff
            ? "Karyawan, Akun Multi-HP & Absensi Foto + GPS"
            : "Absensi Karyawan Foto + GPS"}
        </h1>
        <p className="text-xs text-text-muted">
          {canManageStaff
            ? "Buat akun login untuk HP masing-masing karyawan sesuai perannya dalam 1 database toko."
            : "Catat kehadiran masuk dan pulang Anda dengan foto kamera dan titik GPS."}
        </p>
      </div>

      <div className={`grid grid-cols-1 gap-4 ${canManageStaff ? "lg:grid-cols-2" : "max-w-xl"}`}>
        {/* Absensi Card */}
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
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

        {/* Staff Account Creation & Roles (Owner / Manager only) */}
        {canManageStaff && (
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center gap-2 font-bold text-text">
              <Shield className="h-5 w-5 text-accent" />
              <span>Buat Akun Staf (Login di HP Masing-Masing)</span>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama Lengkap Staf"
                  className="rounded-md border border-border-input px-3 py-2 text-sm"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="rounded-md border border-border-input px-2.5 py-2 text-sm"
                >
                  <option value="cashier">Kasir (Kasir, Riwayat, Shift, CRM)</option>
                  <option value="warehouse">Gudang (Produk, Stok Opname, Supplier)</option>
                  <option value="manager">Manager (Semua Fitur Toko)</option>
                  <option value="owner">Owner (Akses Penuh)</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Email Login HP Staf"
                  className="rounded-md border border-border-input px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="Password Awal (min 6)"
                  className="rounded-md border border-border-input px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="No WhatsApp / HP"
                  className="rounded-md border border-border px-3 py-2 text-xs"
                />
                <div className="flex gap-1.5">
                  <input
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="PIN"
                    className="w-20 rounded-md border border-border px-2.5 py-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={creatingStaff}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md bg-accent px-3 py-2 text-xs font-bold text-on-accent disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{creatingStaff ? "Membuat..." : "Buat Akun"}</span>
                  </button>
                </div>
              </div>
              {staffError && <p className="text-xs text-danger">{staffError}</p>}
              <p className="text-[11px] text-text-muted">
                Setelah akun dibuat, staf tinggal buka KasirKU di HP mereka sendiri dan login pakai
                <b> Email + Password</b> di atas untuk mengakses 1 database toko yang sama sesuai
                hak akses perannya.
              </p>
            </form>

            <div className="divide-y divide-border rounded-md border border-border">
              {employees.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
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
                        onClick={() => saveEmployee({ ...e, isActive: !e.isActive })}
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
        )}
      </div>
    </div>
  );
}
