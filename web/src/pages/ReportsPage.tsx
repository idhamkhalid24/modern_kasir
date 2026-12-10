import { useMemo } from "react";
import { Download, TrendingUp } from "lucide-react";
import { usePos } from "../context/PosContext";
import { formatQty, formatRupiah } from "../utils/pricing";

export function ReportsPage() {
  const { transactions } = usePos();

  const stats = useMemo(() => {
    const paid = transactions.filter((t) => t.status === "paid");
    const revenue = paid.reduce((s, t) => s + t.totalIdr, 0);
    const cogs = paid.reduce(
      (s, t) =>
        s + t.items.reduce((isum, i) => isum + Math.round(i.costPriceIdr * i.qty), 0),
      0,
    );
    const grossProfit = revenue - cogs;
    const marginPct = revenue > 0 ? ((grossProfit / revenue) * 100).toFixed(1) : "0.0";

    const byMethod: Record<string, number> = {};
    const productSales: Record<string, { name: string; qty: number; revenue: number }> = {};

    for (const tx of paid) {
      byMethod[tx.paymentMethod] = (byMethod[tx.paymentMethod] || 0) + tx.totalIdr;
      for (const i of tx.items) {
        const cur = productSales[i.productName] || { name: i.productName, qty: 0, revenue: 0 };
        cur.qty += i.baseQtyDeducted || i.qty;
        cur.revenue += i.subtotalIdr;
        productSales[i.productName] = cur;
      }
    }

    const topProducts = Object.values(productSales)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      count: paid.length,
      revenue,
      cogs,
      grossProfit,
      marginPct,
      byMethod: Object.entries(byMethod),
      topProducts,
    };
  }, [transactions]);

  const exportCsv = () => {
    const headers = ["Invoice", "Tanggal", "Kasir", "Pelanggan", "Metode", "Status", "Total"];
    const rows = transactions.map((t) => [
      t.invoiceNo,
      t.createdAt,
      `"${t.cashierName}"`,
      `"${t.customerName}"`,
      t.paymentMethod,
      t.status,
      t.totalIdr,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-penjualan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-text">Laporan Penjualan & Keuangan</h1>
          <p className="text-xs text-text-muted">
            Perhitungan otomatis Omzet, Harga Pokok Penjualan (HPP), dan Laba Kotor.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-text hover:border-accent"
        >
          <Download className="h-4 w-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-text-muted">Total Omzet Lunas</div>
          <div className="mt-1 font-mono text-xl font-bold text-accent">
            {formatRupiah(stats.revenue)}
          </div>
          <div className="mt-1 text-[11px] text-text-muted">{stats.count} transaksi</div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-text-muted">Total Modal (HPP)</div>
          <div className="mt-1 font-mono text-xl font-bold text-text">
            {formatRupiah(stats.cogs)}
          </div>
          <div className="mt-1 text-[11px] text-text-muted">Harga pokok barang terjual</div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-text-muted">Laba Kotor</div>
          <div className="mt-1 font-mono text-xl font-bold text-success">
            {formatRupiah(stats.grossProfit)}
          </div>
          <div className="mt-1 text-[11px] text-success">Margin {stats.marginPct}%</div>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
          <div className="text-xs text-text-muted">Rata-rata Keranjang</div>
          <div className="mt-1 font-mono text-xl font-bold text-text">
            {formatRupiah(stats.count > 0 ? stats.revenue / stats.count : 0)}
          </div>
          <div className="mt-1 text-[11px] text-text-muted">Per transaksi</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Payment Breakdown */}
        <div className="rounded-lg border border-border bg-surface p-5 shadow-card">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-text">
            <TrendingUp className="h-4 w-4 text-accent" />
            <span>Rincian Metode Pembayaran</span>
          </h2>
          {stats.byMethod.length === 0 ? (
            <p className="text-xs text-text-muted">Belum ada transaksi lunas.</p>
          ) : (
            <div className="space-y-3">
              {stats.byMethod.map(([method, total]) => {
                const pct = stats.revenue > 0 ? Math.round((total / stats.revenue) * 100) : 0;
                return (
                  <div key={method}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-semibold uppercase text-text">{method}</span>
                      <span className="font-mono font-bold text-text">
                        {formatRupiah(total)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
                      <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Products */}
        <div className="rounded-lg border border-border bg-surface p-5 shadow-card">
          <h2 className="mb-3 text-sm font-bold text-text">Produk Terlaris</h2>
          {stats.topProducts.length === 0 ? (
            <p className="text-xs text-text-muted">Belum ada data penjualan produk.</p>
          ) : (
            <div className="space-y-2.5">
              {stats.topProducts.map((p, idx) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between rounded-md bg-bg px-3 py-2 text-xs"
                >
                  <div>
                    <span className="mr-2 font-mono font-bold text-accent">#{idx + 1}</span>
                    <span className="font-semibold text-text">{p.name}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-text">{formatRupiah(p.revenue)}</div>
                    <div className="text-[11px] text-text-muted">{formatQty(p.qty)} unit dasar</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
