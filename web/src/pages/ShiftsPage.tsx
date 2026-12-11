import React, { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Clock, Lock, Unlock } from "lucide-react";
import { usePos } from "../context/PosContext";
import { formatRupiah } from "../utils/pricing";

export function ShiftsPage() {
  const {
    activeShift,
    shiftHistory,
    cashMovements,
    openShift,
    addCashMovement,
    closeShift,
    confirmActionPin,
  } = usePos();

  const [openingCash, setOpeningCash] = useState("300000");
  const [openNote, setOpenNote] = useState("");
  const [actualCash, setActualCash] = useState("");
  const [closeNote, setCloseNote] = useState("");

  const [movType, setMovType] = useState<"in" | "out">("out");
  const [movAmount, setMovAmount] = useState("");
  const [movCat, setMovCat] = useState("Operasional Toko");
  const [movNote, setMovNote] = useState("");

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await confirmActionPin("Buka shift kasir baru"))) return;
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
    if (!(await confirmActionPin("Tutup shift kasir"))) return;
    const actual = actualCash === "" ? activeShift.expectedCashIdr : Number(actualCash);
    await closeShift(Math.max(0, actual), closeNote);
    setActualCash("");
    setCloseNote("");
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">Shift Kasir & Kas Kecil (Petty Cash)</h1>
        <p className="text-xs text-text-muted">
          Pantau uang laci kasir secara real-time. Penutupan shift otomatis mengirim rekap ke Bot
          Telegram Owner.
        </p>
      </div>

      {!activeShift ? (
        <div className="max-w-md rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="mb-3 flex items-center gap-2 font-bold text-text">
            <Unlock className="h-5 w-5 text-accent" />
            <span>Buka Shift Kasir Baru</span>
          </div>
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
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Catatan</label>
              <input
                value={openNote}
                onChange={(e) => setOpenNote(e.target.value)}
                placeholder="Misal: Shift Pagi"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
            >
              Mulai Shift Kasir
            </button>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Active Shift Card + Close Form */}
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-text">
                <Clock className="h-5 w-5 text-accent" />
                <span>Shift Aktif: {activeShift.cashierName}</span>
              </div>
              <span className="rounded-pill bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-success">
                BUKA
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
              <div className="text-sm font-bold text-text">Tutup Shift & Rekonsiliasi</div>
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
                placeholder="Catatan tutup shift (opsional)"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-md bg-danger py-2.5 text-sm font-bold text-white"
              >
                <Lock className="h-4 w-4" />
                <span>Tutup Shift & Kirim Rekap Telegram</span>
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
                Riwayat Kas Shift Ini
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

      {/* Shift History */}
      {shiftHistory.length > 0 && (
        <>
          <div className="space-y-2 md:hidden">
            <div className="text-sm font-bold text-text">Riwayat Shift Tertutup</div>
            {shiftHistory.map((s) => (
              <div
                key={s.id}
                className="space-y-1.5 rounded-lg border border-border bg-surface p-3.5 text-xs shadow-card"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-text">{s.cashierName}</span>
                  <span
                    className={`font-mono font-bold ${
                      s.discrepancyIdr === 0 ? "text-success" : "text-danger"
                    }`}
                  >
                    Selisih: {formatRupiah(s.discrepancyIdr)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-border pt-2 text-[11px]">
                  <div>
                    <div className="text-text-muted">Tunai</div>
                    <div className="font-mono font-semibold">{formatRupiah(s.cashSalesIdr)}</div>
                  </div>
                  <div>
                    <div className="text-text-muted">Non-Tunai</div>
                    <div className="font-mono font-semibold">{formatRupiah(s.nonCashSalesIdr)}</div>
                  </div>
                  <div>
                    <div className="text-text-muted">Kas Fisik</div>
                    <div className="font-mono font-bold">{formatRupiah(s.actualCashIdr || 0)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-lg border border-border bg-surface shadow-card md:block">
            <div className="border-b border-border px-4 py-3 text-sm font-bold text-text">
              Riwayat Shift Tertutup
            </div>
            <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-bg text-text-muted">
                <tr>
                  <th className="px-4 py-2.5">Kasir</th>
                  <th className="px-4 py-2.5">Penjualan Tunai</th>
                  <th className="px-4 py-2.5">Non-Tunai</th>
                  <th className="px-4 py-2.5">Kas Fisik</th>
                  <th className="px-4 py-2.5">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shiftHistory.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium text-text">{s.cashierName}</td>
                    <td className="px-4 py-2.5 font-mono">{formatRupiah(s.cashSalesIdr)}</td>
                    <td className="px-4 py-2.5 font-mono">{formatRupiah(s.nonCashSalesIdr)}</td>
                    <td className="px-4 py-2.5 font-mono font-bold">
                      {formatRupiah(s.actualCashIdr || 0)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono font-bold ${
                        s.discrepancyIdr === 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {formatRupiah(s.discrepancyIdr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}
    </div>
  );
}
