import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, formatRupiah, jsonResponse, nowWibLabel } from "../_shared/cors.ts";
import { sendTelegramMessage } from "../_shared/telegram.ts";
import { sendFcmToOutlet } from "../_shared/firebase.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { event_type, outlet_id, payload } = await req.json();
    if (!event_type || !outlet_id) {
      return jsonResponse({ error: "event_type dan outlet_id wajib diisi" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRole);
    const { data: outlet } = await admin
      .from("outlets")
      .select("name, telegram_chat_id")
      .eq("id", outlet_id)
      .maybeSingle();

    const chatId = outlet?.telegram_chat_id || "";
    const outletName = outlet?.name || "Toko Retail";
    let tgRes: { ok: boolean; message_id?: number; error?: string } = { ok: false };
    let fcmRes: Record<string, unknown> = {};

    if (event_type === "new_sale") {
      const msg =
        `<b>Transaksi Baru</b>\n` +
        `Toko: ${outletName}\n` +
        `Nota: <code>${payload.invoice_no}</code>\n` +
        `Kasir: ${payload.cashier_name || "Kasir"}\n` +
        `Total: <b>${formatRupiah(Number(payload.total_idr || 0))}</b>\n` +
        `Bayar: ${String(payload.payment_method || "cash").toUpperCase()}\n` +
        `Waktu: ${nowWibLabel()}`;
      tgRes = await sendTelegramMessage(chatId, msg);
      fcmRes = await sendFcmToOutlet(
        outlet_id,
        `Transaksi ${payload.invoice_no}`,
        `Total ${formatRupiah(Number(payload.total_idr || 0))} via ${payload.payment_method}`,
        { type: "new_sale", invoice_no: String(payload.invoice_no || "") },
      );
    } else if (event_type === "low_stock") {
      const items = (payload.products || []) as Array<{ name: string; stock_qty: number; min_stock: number }>;
      if (items.length > 0) {
        const lines = items
          .map((p) => `- <b>${p.name}</b>: sisa <code>${p.stock_qty}</code> (min ${p.min_stock})`)
          .join("\n");
        const msg =
          `<b>Peringatan Stok Menipis</b>\n` +
          `Toko: ${outletName}\n` +
          `${lines}\n` +
          `Waktu: ${nowWibLabel()}`;
        tgRes = await sendTelegramMessage(chatId, msg);
        fcmRes = await sendFcmToOutlet(
          outlet_id,
          `Stok Menipis (${items.length} produk)`,
          items.map((i) => `${i.name} (${i.stock_qty})`).join(", "),
          { type: "low_stock" },
        );
      }
    } else if (event_type === "shift_closed") {
      const msg =
        `<b>Laporan Tutup Shift Kasir</b>\n` +
        `Toko: ${outletName}\n` +
        `Kasir: ${payload.cashier_name || "Kasir"}\n` +
        `Modal Awal: ${formatRupiah(Number(payload.opening_cash_idr || 0))}\n` +
        `Penjualan Tunai: ${formatRupiah(Number(payload.cash_sales_idr || 0))}\n` +
        `Penjualan Non-Tunai: ${formatRupiah(Number(payload.non_cash_sales_idr || 0))}\n` +
        `Kas Sistem: ${formatRupiah(Number(payload.expected_cash_idr || 0))}\n` +
        `Kas Fisik: ${formatRupiah(Number(payload.actual_cash_idr || 0))}\n` +
        `Selisih: <b>${formatRupiah(Number(payload.discrepancy_idr || 0))}</b>\n` +
        `Waktu: ${nowWibLabel()}`;
      tgRes = await sendTelegramMessage(chatId, msg);
      fcmRes = await sendFcmToOutlet(
        outlet_id,
        `Shift Ditutup (${payload.cashier_name || "Kasir"})`,
        `Kas fisik ${formatRupiah(Number(payload.actual_cash_idr || 0))} | Selisih ${formatRupiah(Number(payload.discrepancy_idr || 0))}`,
        { type: "shift_closed" },
      );
    } else if (event_type === "void_request") {
      const voidId = payload.void_request_id as string;
      const msg =
        `<b>Permintaan Approval ${String(payload.request_type || "void").toUpperCase()}</b>\n` +
        `Toko: ${outletName}\n` +
        `Nota: <code>${payload.invoice_no}</code>\n` +
        `Nominal: <b>${formatRupiah(Number(payload.amount_idr || 0))}</b>\n` +
        `Diajukan oleh: ${payload.requested_by_name || "Kasir"}\n` +
        `Alasan: ${payload.reason || "-"}\n` +
        `Waktu: ${nowWibLabel()}`;

      tgRes = await sendTelegramMessage(chatId, msg, [
        [
          { text: "✅ Setujui", callback_data: `approve_void:${voidId}` },
          { text: "❌ Tolak", callback_data: `reject_void:${voidId}` },
        ],
      ]);

      if (tgRes.ok && tgRes.message_id && voidId) {
        await admin
          .from("void_requests")
          .update({ telegram_message_id: tgRes.message_id, telegram_chat_id: chatId })
          .eq("id", voidId);
      }

      fcmRes = await sendFcmToOutlet(
        outlet_id,
        `Permintaan Void: ${payload.invoice_no}`,
        `${payload.requested_by_name} meminta approval void ${formatRupiah(Number(payload.amount_idr || 0))}`,
        { type: "void_request", void_request_id: String(voidId || "") },
      );
    } else if (event_type === "test_connection") {
      tgRes = await sendTelegramMessage(
        chatId,
        `<b>Tes Koneksi Berhasil</b>\nToko: ${outletName}\nWaktu: ${nowWibLabel()}`,
      );
      fcmRes = await sendFcmToOutlet(
        outlet_id,
        `Tes Notifikasi Firebase`,
        `Notifikasi dari ${outletName} terhubung dengan baik.`,
        { type: "test" },
      );
    }

    return jsonResponse({ ok: true, telegram: tgRes, firebase: fcmRes });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
