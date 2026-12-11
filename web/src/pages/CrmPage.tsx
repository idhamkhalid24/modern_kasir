import React, { useState } from "react";
import { Plus, Tag, Users } from "lucide-react";
import { usePos } from "../context/PosContext";
import { formatRupiah } from "../utils/pricing";

export function CrmPage() {
  const { customers, saveCustomer, promos, savePromo, confirmActionPin } = usePos();

  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cTier, setCTier] = useState<"regular" | "silver" | "gold">("regular");

  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pType, setPType] = useState<"percent" | "fixed">("percent");
  const [pValue, setPValue] = useState("10");
  const [pMin, setPMin] = useState("50000");

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    if (!(await confirmActionPin(`Simpan pelanggan ${cName.trim()}`))) return;
    saveCustomer({
      name: cName.trim(),
      phone: cPhone.trim(),
      email: "",
      memberTier: cTier,
      notes: "",
    });
    setCName("");
    setCPhone("");
  };

  const handleAddPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pCode.trim() || !pName.trim()) return;
    if (!(await confirmActionPin(`Simpan promo ${pCode.trim().toUpperCase()}`))) return;
    savePromo({
      code: pCode.trim().toUpperCase(),
      name: pName.trim(),
      discountType: pType,
      discountValue: Math.max(1, Number(pValue || 1)),
      minPurchaseIdr: Math.max(0, Number(pMin || 0)),
      active: true,
    });
    setPCode("");
    setPName("");
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-bold text-text">Pelanggan, Member Poin & Promo</h1>
        <p className="text-xs text-text-muted">
          Pelanggan member otomatis mendapat poin setiap Rp 10.000 pembelanjaan di kasir.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Pelanggan */}
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center gap-2 font-bold text-text">
            <Users className="h-5 w-5 text-accent" />
            <span>Database Pelanggan ({customers.length})</span>
          </div>

          <form onSubmit={handleAddCustomer} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Nama Pelanggan"
              className="rounded-md border border-border-input px-3 py-2 text-sm"
            />
            <input
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="No WhatsApp"
              className="rounded-md border border-border px-3 py-2 text-sm"
            />
            <div className="flex gap-1.5">
              <select
                value={cTier}
                onChange={(e) => setCTier(e.target.value as "regular" | "silver" | "gold")}
                className="rounded-md border border-border px-2 py-2 text-xs"
              >
                <option value="regular">Regular</option>
                <option value="silver">Silver</option>
                <option value="gold">Gold</option>
              </select>
              <button
                type="submit"
                className="flex flex-1 items-center justify-center rounded-md bg-accent px-3 py-2 text-xs font-bold text-on-accent"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="divide-y divide-border rounded-md border border-border">
            {customers.map((c) => (
              <div key={c.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
                <div>
                  <div className="font-semibold text-text">{c.name}</div>
                  <div className="text-xs text-text-muted">
                    {c.phone || "-"} | Tier: <b className="uppercase">{c.memberTier}</b>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-xs font-bold text-accent">{c.points} Poin</div>
                  <div className="font-mono text-[11px] text-text-muted">
                    Belanja {formatRupiah(c.totalSpentIdr)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Promo & Voucher */}
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center gap-2 font-bold text-text">
            <Tag className="h-5 w-5 text-accent" />
            <span>Promo & Voucher Kasir ({promos.length})</span>
          </div>

          <form onSubmit={handleAddPromo} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                placeholder="Kode Promo (misal: JUMAT20)"
                className="rounded-md border border-border-input px-3 py-2 font-mono text-sm uppercase"
              />
              <input
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="Nama Promo"
                className="rounded-md border border-border-input px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={pType}
                onChange={(e) => setPType(e.target.value as "percent" | "fixed")}
                className="rounded-md border border-border px-2.5 py-2 text-xs"
              >
                <option value="percent">Persen (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select>
              <input
                type="number"
                value={pValue}
                onChange={(e) => setPValue(e.target.value)}
                placeholder="Nilai"
                className="rounded-md border border-border-input px-3 py-2 font-mono text-sm"
              />
              <input
                type="number"
                value={pMin}
                onChange={(e) => setPMin(e.target.value)}
                placeholder="Min Belanja"
                className="rounded-md border border-border px-3 py-2 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-accent py-2 text-sm font-semibold text-on-accent"
            >
              Simpan Promo Baru
            </button>
          </form>

          <div className="divide-y divide-border rounded-md border border-border">
            {promos.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
                <div>
                  <div className="font-mono text-xs font-bold text-accent">{p.code}</div>
                  <div className="text-xs font-medium text-text">{p.name}</div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-bold text-success">
                    {p.discountType === "percent"
                      ? `${p.discountValue}%`
                      : formatRupiah(p.discountValue)}
                  </div>
                  <div className="text-[11px] text-text-muted">
                    Min {formatRupiah(p.minPurchaseIdr)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
