import React, { useEffect, useState } from "react";
import { Eye, EyeOff, ShieldCheck, X } from "lucide-react";
import { verifyActionPin } from "../utils/roles";

export function PinConfirmModal({
  open,
  actionLabel,
  expectedPin,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  actionLabel: string;
  expectedPin: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [pinInput, setPinInput] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setPinInput("");
      setShowPin(false);
      setError("");
    }
  }, [open, actionLabel]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyActionPin(pinInput, expectedPin)) {
      setError("PIN salah. Hubungi Admin jika lupa PIN.");
      return;
    }
    onConfirm();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xs rounded-lg border border-border bg-surface p-5 shadow-pop"
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-text">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <span>Verifikasi PIN</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup"
            className="rounded p-1 text-text-muted hover:bg-bg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-text-muted">
          Masukkan PIN keamanan untuk melanjutkan: <b className="text-text">{actionLabel}</b>
        </p>

        <div className="relative mb-2">
          <input
            type={showPin ? "text" : "password"}
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              if (error) setError("");
            }}
            placeholder="Masukkan PIN"
            className="w-full rounded-md border border-border-input py-2.5 pl-3 pr-9 text-center font-mono text-base font-bold tracking-widest focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowPin((prev) => !prev)}
            aria-label={showPin ? "Sembunyikan PIN" : "Lihat PIN"}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text"
          >
            {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {error && <p className="mb-3 text-center text-xs font-medium text-danger">{error}</p>}

        <div className="mt-3 flex gap-2">
          <button
            type="submit"
            className="flex-1 rounded-md bg-accent py-2 text-xs font-bold text-on-accent"
          >
            Konfirmasi
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-border px-3 py-2 text-xs font-medium text-text hover:bg-bg"
          >
            Batal
          </button>
        </div>
      </form>
    </div>
  );
}
