import { Printer, X } from "lucide-react";
import { usePos } from "../context/PosContext";
import { printEscPosThermal } from "../services/androidBridge";
import type { Transaction } from "../types/pos";
import { formatQty, formatRupiah } from "../utils/pricing";

export function ReceiptModal({
  transaction,
  onClose,
}: {
  transaction: Transaction | null;
  onClose: () => void;
}) {
  const { activeOutlet, brand, integrations, notify } = usePos();

  if (!transaction) return null;

  const totalPaid = transaction.payments.reduce((s, p) => s + p.paidIdr, 0);
  const totalChange = transaction.payments.reduce((s, p) => s + p.changeIdr, 0);
  const dateLabel = new Date(transaction.createdAt).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const handlePrint = () => {
    const res = printEscPosThermal({
      printerMac: integrations.printerMac,
      paperWidthMm: integrations.printerWidthMm,
      storeName: activeOutlet.name,
      storeAddress: activeOutlet.address,
      storePhone: activeOutlet.phone,
      headerText: activeOutlet.receiptHeader || brand.receiptHeader,
      footerText: activeOutlet.receiptFooter || brand.receiptFooter,
      invoiceNo: transaction.invoiceNo,
      dateLabel,
      cashierName: transaction.cashierName,
      customerName: transaction.customerName,
      items: transaction.items.map((i) => ({
        name: i.productName,
        qtyLabel: `${formatQty(i.qty)} ${i.unitName}`,
        priceLabel: i.subtotalIdr > 0 ? formatRupiah(i.unitPriceIdr) : "Harga Tawar",
        subtotalLabel: i.subtotalIdr > 0 ? formatRupiah(i.subtotalIdr) : "-",
      })),
      subtotalLabel: formatRupiah(transaction.subtotalIdr),
      discountLabel: formatRupiah(transaction.discountIdr),
      taxLabel: formatRupiah(transaction.taxIdr),
      totalLabel: formatRupiah(transaction.totalIdr),
      paymentLabel: transaction.paymentMethod.toUpperCase(),
      paidLabel: formatRupiah(totalPaid),
      changeLabel: formatRupiah(totalChange),
    });

    if (res.ok) {
      notify("success", res.message);
    } else {
      notify("warning", res.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-sm flex-col rounded-lg bg-surface shadow-pop">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="font-bold text-text">Struk Transaksi</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-text-muted hover:bg-bg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-bg p-4">
          <div
            id="thermal-receipt-print"
            className="mx-auto w-full max-w-[300px] rounded-md border border-border bg-white p-4 font-mono text-xs text-slate-900 shadow-sm"
          >
            <div className="text-center">
              <div className="text-sm font-bold uppercase">{activeOutlet.name}</div>
              {activeOutlet.address && <div className="text-[11px]">{activeOutlet.address}</div>}
              {activeOutlet.phone && <div className="text-[11px]">Telp: {activeOutlet.phone}</div>}
              {(activeOutlet.receiptHeader || brand.receiptHeader) && (
                <div className="mt-1 text-[11px] italic">
                  {activeOutlet.receiptHeader || brand.receiptHeader}
                </div>
              )}
            </div>

            <div className="my-2 border-t border-dashed border-slate-400" />
            <div className="space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span>No Nota</span>
                <span className="font-semibold">{transaction.invoiceNo}</span>
              </div>
              <div className="flex justify-between">
                <span>Tanggal</span>
                <span>{dateLabel}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir</span>
                <span>{transaction.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Pelanggan</span>
                <span>{transaction.customerName}</span>
              </div>
            </div>

            <div className="my-2 border-t border-dashed border-slate-400" />
            <div className="space-y-1.5">
              {transaction.items.map((item, idx) => (
                <div key={idx}>
                  <div className="font-semibold">{item.productName}</div>
                  <div className="flex justify-between text-[11px]">
                    <span>
                      {item.subtotalIdr > 0
                        ? `${formatQty(item.qty)} ${item.unitName} x ${formatRupiah(item.unitPriceIdr)}`
                        : `${formatQty(item.qty)} ${item.unitName} (Harga Tawar)`}
                    </span>
                    <span>{item.subtotalIdr > 0 ? formatRupiah(item.subtotalIdr) : "-"}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="my-2 border-t border-dashed border-slate-400" />
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(transaction.subtotalIdr)}</span>
              </div>
              {transaction.discountIdr > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(transaction.discountIdr)}</span>
                </div>
              )}
              {transaction.taxIdr > 0 && (
                <div className="flex justify-between">
                  <span>Pajak</span>
                  <span>{formatRupiah(transaction.taxIdr)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs font-bold">
                <span>TOTAL</span>
                <span>{formatRupiah(transaction.totalIdr)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bayar ({transaction.paymentMethod.toUpperCase()})</span>
                <span>{formatRupiah(totalPaid)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kembali</span>
                <span>{formatRupiah(totalChange)}</span>
              </div>
            </div>

            <div className="my-2 border-t border-dashed border-slate-400" />
            <div className="text-center text-[10px]">
              {activeOutlet.receiptFooter || brand.receiptFooter}
            </div>
          </div>
        </div>

        <div className="flex gap-2 border-t border-border p-3">
          <button
            type="button"
            onClick={handlePrint}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-sm font-semibold text-on-accent"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak Struk ({integrations.printerWidthMm}mm)</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border px-4 py-2.5 text-sm font-medium text-text hover:bg-bg"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
