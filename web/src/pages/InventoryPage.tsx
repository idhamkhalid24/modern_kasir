import React, { useMemo, useState } from "react";
import { AlertTriangle, Boxes, ClipboardCheck, Edit, Plus, Search, Trash2, Truck, X } from "lucide-react";
import { usePos } from "../context/PosContext";
import type { Product, ProductUnit, WholesaleTier } from "../types/pos";
import { formatQty, formatRupiah, generateUuid } from "../utils/pricing";

export function InventoryPage() {
  const {
    categories,
    products,
    saveProduct,
    deleteProduct,
    stockMovements,
    recordStockOpname,
    recordSupplierPurchase,
    confirmActionPin,
    activeOutlet,
  } = usePos();

  const [tab, setTab] = useState<"products" | "opname" | "purchase" | "ledger">("products");
  const [search, setSearch] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Opname state
  const [opnameProdId, setOpnameProdId] = useState(products[0]?.id || "");
  const [opnameQty, setOpnameQty] = useState("0");
  const [opnameNote, setOpnameNote] = useState("");

  // Purchase state
  const [poSupplier, setPoSupplier] = useState("Distributor Utama");
  const [poInvoice, setPoInvoice] = useState("PO-" + new Date().toISOString().slice(0, 10));
  const [poProdId, setPoProdId] = useState(products[0]?.id || "");
  const [poConv, setPoConv] = useState("1");
  const [poUnitName, setPoUnitName] = useState("Pcs");
  const [poQty, setPoQty] = useState("10");
  const [poCost, setPoCost] = useState("2500");

  // Product Form fields
  const [fName, setFName] = useState("");
  const [fSku, setFSku] = useState("");
  const [fBarcode, setFBarcode] = useState("");
  const [fCategoryId, setFCategoryId] = useState(categories[0]?.id || "");
  const [fBaseUnit, setFBaseUnit] = useState("Pcs");
  const [fCost, setFCost] = useState("0");
  const [fSell, setFSell] = useState("0");
  const [fStock, setFStock] = useState("0");
  const [fMinStock, setFMinStock] = useState("5");
  const [fUnits, setFUnits] = useState<ProductUnit[]>([]);
  const [fTiers, setFTiers] = useState<WholesaleTier[]>([]);

  const openProductModal = (prod?: Product) => {
    if (prod) {
      setEditingProduct(prod);
      setFName(prod.name);
      setFSku(prod.sku);
      setFBarcode(prod.barcode);
      setFCategoryId(prod.categoryId);
      setFBaseUnit(prod.baseUnit);
      setFCost(String(prod.costPriceIdr));
      setFSell(String(prod.sellPriceIdr));
      setFStock(String(prod.stockQty));
      setFMinStock(String(prod.minStock));
      setFUnits(prod.units);
      setFTiers(prod.wholesaleTiers);
    } else {
      setEditingProduct(null);
      setFName("");
      setFSku("SKU-" + Math.floor(100 + Math.random() * 900));
      setFBarcode("");
      setFCategoryId(categories[0]?.id || "");
      setFBaseUnit("Pcs");
      setFCost("0");
      setFSell("0");
      setFStock("0");
      setFMinStock("5");
      setFUnits([]);
      setFTiers([]);
    }
    setModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = editingProduct
      ? `Simpan perubahan produk ${fName.trim() || editingProduct.name}`
      : `Tambah produk baru ${fName.trim()}`;
    if (!(await confirmActionPin(label))) return;
    await saveProduct({
      id: editingProduct?.id,
      outletId: activeOutlet.id,
      categoryId: fCategoryId,
      sku: fSku.trim(),
      barcode: fBarcode.trim(),
      name: fName.trim(),
      baseUnit: fBaseUnit.trim() || "Pcs",
      costPriceIdr: Math.max(0, Number(fCost || 0)),
      sellPriceIdr: Math.max(0, Number(fSell || 0)),
      stockQty: Number(fStock || 0),
      minStock: Number(fMinStock || 0),
      isActive: true,
      units: fUnits,
      wholesaleTiers: fTiers,
    });
    setModalOpen(false);
  };

  const handleDeleteProduct = async (prod: Product) => {
    if (!(await confirmActionPin(`Hapus produk ${prod.name}`))) return;
    await deleteProduct(prod.id);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q),
    );
  }, [products, search]);

  const lowStockCount = products.filter((p) => p.stockQty <= p.minStock).length;

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-bold text-text">Produk, Multi-Satuan, Grosir & Gudang</h1>
          <p className="text-xs text-text-muted">
            {products.length} produk terdaftar | {lowStockCount} produk stok menipis
          </p>
        </div>
        <button
          type="button"
          onClick={() => openProductModal()}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Produk</span>
        </button>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {[
          { id: "products" as const, label: "Daftar Produk", icon: Boxes },
          { id: "opname" as const, label: "Stock Opname", icon: ClipboardCheck },
          { id: "purchase" as const, label: "Barang Masuk Supplier", icon: Truck },
          { id: "ledger" as const, label: "Kartu Stok", icon: AlertTriangle },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                tab === t.id ? "bg-accent text-on-accent" : "bg-surface text-text-muted hover:text-text"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "products" && (
        <div className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, SKU, atau barcode..."
              className="w-full rounded-md border border-border bg-surface py-2 pl-9 pr-3 text-sm"
            />
          </div>

          {/* Mobile Product Cards */}
          <div className="space-y-2.5 md:hidden">
            {filteredProducts.map((p) => (
              <div
                key={p.id}
                className="space-y-2 rounded-lg border border-border bg-surface p-3.5 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-text">{p.name}</div>
                    <div className="font-mono text-xs text-text-muted">
                      {p.sku} | {p.barcode || "Tanpa barcode"}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-pill px-2.5 py-0.5 font-mono text-xs font-bold ${
                      p.stockQty <= p.minStock
                        ? "bg-red-50 text-danger"
                        : "bg-emerald-50 text-success"
                    }`}
                  >
                    {formatQty(p.stockQty)} {p.baseUnit}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-text-muted">Modal: {formatRupiah(p.costPriceIdr)}</span>
                  <span className="font-mono font-bold text-accent">
                    Jual: {formatRupiah(p.sellPriceIdr)}/{p.baseUnit}
                  </span>
                </div>

                {(p.units.length > 0 || p.wholesaleTiers.length > 0) && (
                  <div className="space-y-0.5 rounded-md bg-bg px-2.5 py-1.5 text-[11px]">
                    {p.units.map((u) => (
                      <div key={u.id} className="text-text">
                        {u.unitName} = {u.conversionQty} {p.baseUnit} ({formatRupiah(u.sellPriceIdr)})
                      </div>
                    ))}
                    {p.wholesaleTiers.map((t) => (
                      <div key={t.id} className="text-success">
                        {t.label} (&gt;={t.minQty}): {formatRupiah(t.unitPriceIdr)}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openProductModal(p)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-bg py-1.5 text-xs font-semibold text-text"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProduct(p)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-1.5 text-xs font-semibold text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Product Table */}
          <div className="hidden overflow-hidden rounded-lg border border-border bg-surface shadow-card md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-bg text-xs uppercase text-text-muted">
                  <tr>
                    <th className="px-4 py-3">Produk & Barcode</th>
                    <th className="px-4 py-3">HPP / Jual</th>
                    <th className="px-4 py-3">Multi-Satuan & Grosir</th>
                    <th className="px-4 py-3">Stok</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-bg/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-text">{p.name}</div>
                        <div className="font-mono text-xs text-text-muted">
                          {p.sku} | {p.barcode || "Tanpa barcode"}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div className="text-text-muted">Modal: {formatRupiah(p.costPriceIdr)}</div>
                        <div className="font-bold text-accent">
                          Jual: {formatRupiah(p.sellPriceIdr)}/{p.baseUnit}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.units.map((u) => (
                          <div key={u.id} className="text-text">
                            {u.unitName} = {u.conversionQty} {p.baseUnit} ({formatRupiah(u.sellPriceIdr)})
                          </div>
                        ))}
                        {p.wholesaleTiers.map((t) => (
                          <div key={t.id} className="text-success">
                            {t.label} (&gt;={t.minQty}): {formatRupiah(t.unitPriceIdr)}
                          </div>
                        ))}
                        {p.units.length === 0 && p.wholesaleTiers.length === 0 && (
                          <span className="text-text-muted">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-pill px-2.5 py-0.5 font-mono text-xs font-bold ${
                            p.stockQty <= p.minStock
                              ? "bg-red-50 text-danger"
                              : "bg-emerald-50 text-success"
                          }`}
                        >
                          {formatQty(p.stockQty)} {p.baseUnit}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProductModal(p)}
                            className="rounded-md border border-border p-1.5 text-text hover:border-accent"
                          >
                            <Edit className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="rounded-md border border-red-200 p-1.5 text-danger hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "opname" && (
        <div className="max-w-lg rounded-lg border border-border bg-surface p-5 shadow-card">
          <h2 className="mb-3 text-base font-bold text-text">Penyesuaian Stock Opname</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!opnameProdId) return;
              if (!(await confirmActionPin("Simpan penyesuaian Stock Opname"))) return;
              await recordStockOpname(opnameProdId, Number(opnameQty || 0), opnameNote);
              setOpnameNote("");
            }}
            className="space-y-3"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Pilih Produk</label>
              <select
                value={opnameProdId}
                onChange={(e) => {
                  setOpnameProdId(e.target.value);
                  const found = products.find((p) => p.id === e.target.value);
                  if (found) setOpnameQty(String(found.stockQty));
                }}
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stok Sistem: {p.stockQty} {p.baseUnit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Stok Fisik Hasil Hitung
              </label>
              <input
                type="number"
                step="any"
                required
                value={opnameQty}
                onChange={(e) => setOpnameQty(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Catatan</label>
              <input
                value={opnameNote}
                onChange={(e) => setOpnameNote(e.target.value)}
                placeholder="Misal: Audit rak mingguan"
                className="w-full rounded-md border border-border px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent"
            >
              Simpan Penyesuaian Stok
            </button>
          </form>
        </div>
      )}

      {tab === "purchase" && (
        <div className="max-w-lg rounded-lg border border-border bg-surface p-5 shadow-card">
          <h2 className="mb-3 text-base font-bold text-text">Penerimaan Barang Supplier</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!poProdId) return;
              if (!(await confirmActionPin("Simpan barang masuk supplier"))) return;
              await recordSupplierPurchase({
                supplierName: poSupplier,
                invoiceNo: poInvoice,
                productId: poProdId,
                unitName: poUnitName,
                conversionQty: Math.max(1, Number(poConv || 1)),
                qty: Math.max(1, Number(poQty || 1)),
                unitCostIdr: Math.max(0, Number(poCost || 0)),
                note: "Pembelian gudang",
              });
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Supplier</label>
                <input
                  required
                  value={poSupplier}
                  onChange={(e) => setPoSupplier(e.target.value)}
                  className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">No Faktur</label>
                <input
                  required
                  value={poInvoice}
                  onChange={(e) => setPoInvoice(e.target.value)}
                  className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">Produk</label>
              <select
                value={poProdId}
                onChange={(e) => setPoProdId(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.baseUnit})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Satuan Beli</label>
                <input
                  value={poUnitName}
                  onChange={(e) => setPoUnitName(e.target.value)}
                  placeholder="Dus"
                  className="w-full rounded-md border border-border px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Isi per Satuan</label>
                <input
                  type="number"
                  min={1}
                  value={poConv}
                  onChange={(e) => setPoConv(e.target.value)}
                  className="w-full rounded-md border border-border px-2.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-muted">Qty Masuk</label>
                <input
                  type="number"
                  min={1}
                  value={poQty}
                  onChange={(e) => setPoQty(e.target.value)}
                  className="w-full rounded-md border border-border px-2.5 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-muted">
                Harga Beli per Satuan (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={poCost}
                onChange={(e) => setPoCost(e.target.value)}
                className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent"
            >
              Simpan Barang Masuk
            </button>
          </form>
        </div>
      )}

      {tab === "ledger" && (
        <>
          <div className="space-y-2 md:hidden">
            {stockMovements.slice(0, 50).map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-border bg-surface p-3 text-xs shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-text">{m.productName}</div>
                  <span
                    className={`font-mono font-bold ${
                      m.qtyDelta >= 0 ? "text-success" : "text-danger"
                    }`}
                  >
                    {m.qtyDelta >= 0 ? `+${formatQty(m.qtyDelta)}` : formatQty(m.qtyDelta)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-text-muted">
                  <span className="uppercase">
                    {m.refType} | Sisa: {formatQty(m.stockAfter)}
                  </span>
                  <span>
                    {new Date(m.createdAt).toLocaleString("id-ID", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
                {m.note && <div className="mt-1 text-[11px] text-text-muted">{m.note}</div>}
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-lg border border-border bg-surface shadow-card md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg text-xs uppercase text-text-muted">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Produk</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Perubahan</th>
                  <th className="px-4 py-3">Sisa</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {stockMovements.slice(0, 50).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 text-xs text-text-muted">
                      {new Date(m.createdAt).toLocaleString("id-ID", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-text">{m.productName}</td>
                    <td className="px-4 py-2.5 text-xs uppercase">{m.refType}</td>
                    <td
                      className={`px-4 py-2.5 font-mono font-bold ${
                        m.qtyDelta >= 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {m.qtyDelta >= 0 ? `+${formatQty(m.qtyDelta)}` : formatQty(m.qtyDelta)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{formatQty(m.stockAfter)}</td>
                    <td className="px-4 py-2.5 text-xs text-text-muted">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Product CRUD Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg bg-surface shadow-pop">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h3 className="font-bold text-text">
                {editingProduct ? "Edit Produk" : "Tambah Produk Baru"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-text-muted" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-text-muted">Nama Produk</label>
                  <input
                    required
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">SKU</label>
                  <input
                    required
                    value={fSku}
                    onChange={(e) => setFSku(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Barcode</label>
                  <input
                    value={fBarcode}
                    onChange={(e) => setFBarcode(e.target.value)}
                    placeholder="899..."
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Kategori</label>
                  <select
                    value={fCategoryId}
                    onChange={(e) => setFCategoryId(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Satuan Dasar</label>
                  <input
                    value={fBaseUnit}
                    onChange={(e) => setFBaseUnit(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Harga Modal / HPP</label>
                  <input
                    type="number"
                    min={0}
                    value={fCost}
                    onChange={(e) => setFCost(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Harga Jual Dasar</label>
                  <input
                    type="number"
                    min={0}
                    value={fSell}
                    onChange={(e) => setFSell(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Stok Saat Ini</label>
                  <input
                    type="number"
                    step="any"
                    value={fStock}
                    onChange={(e) => setFStock(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-text-muted">Batas Alert Stok Min</label>
                  <input
                    type="number"
                    step="any"
                    value={fMinStock}
                    onChange={(e) => setFMinStock(e.target.value)}
                    className="w-full rounded-md border border-border-input px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              {/* Multi-Satuan Editor */}
              <div className="rounded-md border border-border bg-bg p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-text">Satuan Tambahan (Pack / Dus)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFUnits((prev) => [
                        ...prev,
                        {
                          id: generateUuid(),
                          productId: editingProduct?.id || "",
                          unitName: "Dus (12 Pcs)",
                          conversionQty: 12,
                          barcode: "",
                          sellPriceIdr: Number(fSell || 0) * 11,
                          isDefault: false,
                        },
                      ])
                    }
                    className="text-xs font-semibold text-accent"
                  >
                    + Tambah Satuan
                  </button>
                </div>
                <div className="space-y-2">
                  {fUnits.map((u, idx) => (
                    <div key={u.id} className="grid grid-cols-4 gap-2">
                      <input
                        value={u.unitName}
                        onChange={(e) =>
                          setFUnits((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, unitName: e.target.value } : x)),
                          )
                        }
                        placeholder="Nama Satuan"
                        className="rounded-sm border border-border bg-surface px-2 py-1 text-xs"
                      />
                      <input
                        type="number"
                        value={u.conversionQty}
                        onChange={(e) =>
                          setFUnits((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, conversionQty: Number(e.target.value) || 1 } : x,
                            ),
                          )
                        }
                        placeholder="Isi"
                        className="rounded-sm border border-border bg-surface px-2 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        value={u.sellPriceIdr}
                        onChange={(e) =>
                          setFUnits((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, sellPriceIdr: Number(e.target.value) || 0 } : x,
                            ),
                          )
                        }
                        placeholder="Harga Jual"
                        className="rounded-sm border border-border bg-surface px-2 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setFUnits((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-sm bg-red-50 px-2 py-1 text-xs text-danger"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Harga Grosir Editor */}
              <div className="rounded-md border border-border bg-bg p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-text">Harga Grosir Bertingkat</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFTiers((prev) => [
                        ...prev,
                        {
                          id: generateUuid(),
                          productId: editingProduct?.id || "",
                          minQty: 5,
                          unitPriceIdr: Math.max(0, Number(fSell || 0) - 200),
                          label: "Grosir 5+",
                        },
                      ])
                    }
                    className="text-xs font-semibold text-accent"
                  >
                    + Tambah Tier Grosir
                  </button>
                </div>
                <div className="space-y-2">
                  {fTiers.map((t, idx) => (
                    <div key={t.id} className="grid grid-cols-4 gap-2">
                      <input
                        type="number"
                        min={2}
                        value={t.minQty}
                        onChange={(e) =>
                          setFTiers((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, minQty: Number(e.target.value) || 2 } : x,
                            ),
                          )
                        }
                        placeholder="Min Qty"
                        className="rounded-sm border border-border bg-surface px-2 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        value={t.unitPriceIdr}
                        onChange={(e) =>
                          setFTiers((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, unitPriceIdr: Number(e.target.value) || 0 } : x,
                            ),
                          )
                        }
                        placeholder="Harga Grosir"
                        className="rounded-sm border border-border bg-surface px-2 py-1 font-mono text-xs"
                      />
                      <input
                        value={t.label}
                        onChange={(e) =>
                          setFTiers((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                          )
                        }
                        placeholder="Label"
                        className="rounded-sm border border-border bg-surface px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setFTiers((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-sm bg-red-50 px-2 py-1 text-xs text-danger"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 rounded-md bg-accent py-2.5 text-sm font-bold text-on-accent"
                >
                  Simpan Produk
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-border px-4 py-2.5 text-sm"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
