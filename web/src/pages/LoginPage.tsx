import React, { useEffect, useState } from "react";
import { Cloud, KeyRound, Lock, ShieldCheck, Store, UserCheck, Users } from "lucide-react";
import { usePos } from "../context/PosContext";

export function LoginPage() {
  const {
    brand,
    employees,
    loginWithPin,
    loginDemoUser,
    loginWithSupabaseEmail,
    registerOwnerSupabase,
    integrations,
    saveIntegrations,
    supabaseConnected,
    cloudSessionActive,
    activeOutlet,
  } = usePos();

  const [tab, setTab] = useState<"cloud" | "pin" | "setup">(
    cloudSessionActive ? "pin" : supabaseConnected ? "cloud" : "pin",
  );
  useEffect(() => {
    if (cloudSessionActive) setTab("pin");
  }, [cloudSessionActive]);

  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");

  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [outletName, setOutletName] = useState("");
  const [authMsg, setAuthMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const [sbUrl, setSbUrl] = useState(integrations.supabaseUrl);
  const [sbKey, setSbKey] = useState(integrations.supabaseAnonKey);

  const handlePinDigit = (d: string) => {
    setPinError("");
    if (pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      if (!loginWithPin(next)) {
        setPinError("PIN tidak dikenali. Contoh demo: 1234 (Owner) atau 1111 (Kasir)");
      }
    }
  };

  const handleCloudSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthMsg("");
    const res = isRegister
      ? await registerOwnerSupabase(email, password, fullName, outletName)
      : await loginWithSupabaseEmail(email, password);
    setLoading(false);
    if (!res.ok || res.error) {
      setAuthMsg(res.error || "Terjadi kesalahan");
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-card">
        <div className="mb-5 flex items-center gap-3">
          <img
            src={brand.logoUrl}
            alt={brand.appName}
            className="h-12 w-12 rounded-md border border-border object-contain"
          />
          <div>
            <h1 className="text-xl font-bold text-text">{brand.appName}</h1>
            <p className="text-xs text-text-muted">{brand.tagline}</p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-3 gap-1 rounded-md bg-bg p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("cloud")}
            className={`rounded-sm py-2 ${tab === "cloud" ? "bg-surface text-accent shadow-sm" : "text-text-muted"}`}
          >
            Login Akun
          </button>
          <button
            type="button"
            onClick={() => setTab("pin")}
            className={`rounded-sm py-2 ${tab === "pin" ? "bg-surface text-accent shadow-sm" : "text-text-muted"}`}
          >
            PIN / Demo
          </button>
          <button
            type="button"
            onClick={() => setTab("setup")}
            className={`rounded-sm py-2 ${tab === "setup" ? "bg-surface text-accent shadow-sm" : "text-text-muted"}`}
          >
            Server
          </button>
        </div>

        {tab === "cloud" && (
          <form onSubmit={handleCloudSubmit} className="space-y-3">
            {!supabaseConnected && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-warning">
                Supabase belum terisi. Silakan isi URL & Anon Key di tab <b>Server</b>.
              </div>
            )}

            <div className="rounded-md border border-border bg-bg p-3 text-xs text-text-muted">
              {isRegister ? (
                <div className="flex items-start gap-2">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>
                    <b>Daftar Toko Baru (Khusus Owner)</b>. Setelah masuk, Anda bisa membuatkan akun
                    login untuk masing-masing karyawan di menu <b>Karyawan</b>.
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>
                    <b>Login Owner &amp; Karyawan:</b> Masukkan <b>Email &amp; Password</b> Anda.
                    Menu akan otomatis menyesuaikan peran (<b>Owner / Kasir / Gudang</b>).
                  </span>
                </div>
              )}
            </div>

            {isRegister && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    Nama Lengkap Owner
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Idham Pratama"
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">
                    Nama Toko / Minimarket
                  </label>
                  <input
                    required
                    value={outletName}
                    onChange={(e) => setOutletName(e.target.value)}
                    placeholder="Contoh: Toko Berkah Jaya"
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@tokoanda.com"
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
              />
            </div>

            {authMsg && <p className="text-xs font-medium text-danger">{authMsg}</p>}

            <button
              type="submit"
              disabled={loading || !supabaseConnected}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              <Cloud className="h-4 w-4" />
              <span>
                {loading
                  ? "Memproses..."
                  : isRegister
                    ? "Daftar Toko Baru (Owner)"
                    : "Masuk (Owner / Staf)"}
              </span>
            </button>

            <div className="space-y-1.5 border-t border-border pt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setAuthMsg("");
                }}
                className="text-xs font-semibold text-accent hover:underline"
              >
                {isRegister
                  ? "Sudah punya akun Owner / Staf? Login di sini"
                  : "Owner baru? Daftar Toko Pertama di sini"}
              </button>
              {!isRegister && (
                <p className="text-[11px] text-text-muted">
                  Untuk <b>Karyawan</b>: jangan daftar toko baru — minta Owner membuatkan Email
                  &amp; Password Anda dari menu <b>Karyawan</b>.
                </p>
              )}
            </div>
          </form>
        )}

        {tab === "pin" && (
          <div className="space-y-4">
            {cloudSessionActive && (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-center text-xs font-medium text-success">
                <ShieldCheck className="mr-1 inline h-4 w-4" />
                Cloud aktif ({activeOutlet.name}). Masukkan PIN Staf untuk buka kasir.
              </div>
            )}
            <div className="text-center">
              <div className="mb-1 flex items-center justify-center gap-1.5 text-sm font-semibold text-text">
                <Lock className="h-4 w-4 text-accent" />
                <span>Masukkan PIN Kasir / Owner</span>
              </div>
              <div className="mx-auto my-2 flex h-11 w-44 items-center justify-center rounded-md border border-border bg-bg font-mono text-xl tracking-[0.4em]">
                {pin.replace(/./g, "*") || "----"}
              </div>
              {pinError && <p className="text-xs text-danger">{pinError}</p>}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "OK"].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (k === "C") {
                      setPin("");
                      setPinError("");
                    } else if (k === "OK") {
                      if (!loginWithPin(pin)) setPinError("PIN tidak cocok");
                    } else {
                      handlePinDigit(k);
                    }
                  }}
                  className={`rounded-md border border-border py-3 text-base font-bold transition ${
                    k === "OK"
                      ? "bg-accent text-on-accent"
                      : k === "C"
                        ? "bg-red-50 text-danger"
                        : "bg-bg text-text hover:bg-slate-200/70"
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            {!cloudSessionActive && (
              <div className="border-t border-border pt-3">
                <div className="mb-2 text-center text-xs text-text-muted">
                  Atau uji coba offline ({employees.length} staf demo tersedia):
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => loginDemoUser("owner")}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-accent bg-teal-50 py-2 text-xs font-semibold text-accent"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>Demo Owner (1234)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => loginDemoUser("cashier")}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-2 text-xs font-semibold text-text"
                  >
                    <Store className="h-4 w-4" />
                    <span>Demo Kasir (1111)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "setup" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <KeyRound className="h-4 w-4 text-accent" />
              <span>Konfigurasi Server Supabase (sudah terisi default):</span>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Supabase Project URL
              </label>
              <input
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://xyzcompany.supabase.co"
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Supabase Anon Key
              </label>
              <textarea
                rows={3}
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                saveIntegrations({ supabaseUrl: sbUrl, supabaseAnonKey: sbKey });
                setTab("cloud");
              }}
              className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent"
            >
              Simpan &amp; Kembali ke Login
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
