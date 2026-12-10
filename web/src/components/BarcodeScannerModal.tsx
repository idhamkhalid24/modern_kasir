import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, X } from "lucide-react";

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}) {
  const [errorMsg, setErrorMsg] = useState("");
  const [manualCode, setManualCode] = useState("");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = "tokopos-barcode-reader";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErrorMsg("");

    const timer = setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 12, qrbox: { width: 250, height: 150 } },
          (decodedText) => {
            if (cancelled) return;
            onDetected(decodedText);
            onClose();
          },
          () => {
            // ignore frame decode misses
          },
        );
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            `Kamera tidak dapat diakses (${(err as Error).message || "Izin kamera ditolak"}). Anda tetap dapat mengetik barcode manual di bawah.`,
          );
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s && s.isScanning) {
        s.stop().catch(() => {});
      }
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-lg bg-surface p-4 shadow-pop">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-text">
            <Camera className="h-5 w-5 text-accent" />
            <span>Scan Barcode / QR Produk</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-text-muted hover:bg-bg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          id={regionId}
          className="mb-3 min-h-[240px] w-full overflow-hidden rounded-md border border-border bg-black"
        />

        {errorMsg && (
          <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-warning">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) {
              onDetected(manualCode.trim());
              setManualCode("");
              onClose();
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Atau ketik kode barcode / SKU..."
            className="flex-1 rounded-md border border-border-input px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent"
          >
            Cari
          </button>
        </form>
      </div>
    </div>
  );
}
