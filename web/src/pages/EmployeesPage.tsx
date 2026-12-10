import React, { useRef, useState } from "react";
import { Camera, MapPin, Plus, Shield, UserCheck } from "lucide-react";
import { usePos } from "../context/PosContext";
import { getDeviceGpsCoordinates } from "../services/androidBridge";
import type { UserRole } from "../types/pos";

export function EmployeesPage() {
  const { employees, saveEmployee, attendances, clockAttendance, activeOutlet, notify } = usePos();

  const [fullName, setFullName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [pinCode, setPinCode] = useState("3333");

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

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    await saveEmployee({
      outletId: activeOutlet.id,
      fullName: fullName.trim(),
      email: staffEmail.trim().toLowerCase(),
      phone: staffPhone.trim(),
      role,
      pinCode: pinCode || "1234",
      commissionBps: 0,
      isActive: true,
    });
    setFullName("");
    setStaffEmail("");
    setStaffPhone("");
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">Karyawan, Hak Akses & Absensi Foto + GPS</h1>
        <p className="text-xs text-text-muted">
          Kelola PIN akses kasir dan catat kehadiran staf dengan bukti foto & lokasi toko.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Absensi Card */}
        <div className="space-y-3 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center gap-2 font-bold text-text">
            <UserCheck className="h-5 w-5 text-accent" />
            <span>Absensi Karyawan</span>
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
              {attendances.slice(0, 5).map((a) => (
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

        {/* Staff & Roles */}
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center gap-2 font-bold text-text">
            <Shield className="h-5 w-5 text-accent" />
            <span>Daftar Staf & PIN Akses</span>
          </div>

          <form onSubmit={handleAddStaff} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama Staf"
                className="rounded-md border border-border-input px-3 py-2 text-sm"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="rounded-md border border-border-input px-2.5 py-2 text-sm"
              >
                <option value="cashier">Kasir</option>
                <option value="warehouse">Gudang</option>
                <option value="manager">Manager</option>
                <option value="owner">Owner</option>
              </select>
              <input
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="PIN 4-6 digit"
                className="rounded-md border border-border-input px-2.5 py-2 font-mono text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="email"
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Email (opsional, untuk login HP staf)"
                className="rounded-md border border-border px-3 py-2 text-xs sm:col-span-2"
              />
              <div className="flex gap-1.5">
                <input
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="No HP"
                  className="w-24 rounded-md border border-border px-2.5 py-2 text-xs sm:w-auto sm:flex-1"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-md bg-accent px-3 py-2 text-xs font-bold text-on-accent"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah</span>
                </button>
              </div>
            </div>
            <p className="text-[11px] text-text-muted">
              Login 1 perangkat toko: cukup isi Nama + PIN lalu pakai tombol <b>Ganti Kasir</b>.
              Login dari HP karyawan sendiri: isi juga Email staf, lalu karyawan daftar/login
              dengan email itu.
            </p>
          </form>

          <div className="divide-y divide-border rounded-md border border-border">
            {employees.map((e) => (
              <div key={e.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
                <div>
                  <div className="font-semibold text-text">{e.fullName}</div>
                  <div className="text-xs text-text-muted">
                    <span className="uppercase">{e.role}</span>
                    {e.email ? ` | ${e.email}` : ""}
                  </div>
                </div>
                <span className="rounded-pill bg-bg px-2.5 py-1 font-mono text-xs font-bold text-text">
                  PIN: {e.pinCode}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
