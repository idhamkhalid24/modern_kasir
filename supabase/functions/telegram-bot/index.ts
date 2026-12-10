import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { formatRupiah, jsonResponse, nowWibLabel } from "../_shared/cors.ts";
import {
  answerCallbackQuery,
  editTelegramMessageText,
  sendTelegramMessage,
} from "../_shared/telegram.ts";
import { sendFcmToOutlet } from "../_shared/firebase.ts";

serve(async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ ok: true, status: "Telegram Bot Webhook Ready" });
  }

  const secretHeader = req.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  const expectedSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
  if (expectedSecret && secretHeader !== expectedSecret) {
    return jsonResponse({ error: "Invalid webhook secret" }, 403);
  }

  try {
    const update = await req.json();
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRole);

    // 1. Handle Inline Keyboard Callback (Approve / Reject Void & Refund)
    if (update.callback_query) {
      const cq = update.callback_query;
      const dataStr = String(cq.data || "");
      const chatId = String(cq.message?.chat?.id || "");
      const messageId = Number(cq.message?.message_id || 0);
      const actor = cq.from?.username
        ? `@${cq.from.username}`
        : cq.from?.first_name || "Owner Telegram";

      if (dataStr.startsWith("approve_void:") || dataStr.startsWith("reject_void:")) {
        const isApprove = dataStr.startsWith("approve_void:");
        const voidId = dataStr.split(":")[1];
        const decision = isApprove ? "approved" : "rejected";

        const { data: res } = await admin.rpc("decide_void_request", {
          p_void_request_id: voidId,
          p_decision: decision,
          p_decided_by: actor,
        });

        if (res?.ok) {
          const statusLabel = isApprove ? "✅ DISETUJUI (Stok dikembalikan)" : "❌ DITOLAK";
          await answerCallbackQuery(cq.id, `Permintaan ${res.invoice_no}: ${statusLabel}`);
          if (chatId && messageId) {
            await editTelegramMessageText(
              chatId,
              messageId,
              `<b>Approval Void / Refund</b>\n` +
                `Nota: <code>${res.invoice_no}</code>\n` +
                `Status: <b>${statusLabel}</b>\n` +
                `Oleh: ${actor}\n` +
                `Waktu: ${nowWibLabel()}`,
            );
          }
          await sendFcmToOutlet(
            res.outlet_id,
            `Void ${res.invoice_no} ${isApprove ? "Disetujui" : "Ditolak"}`,
            `Diputuskan oleh ${actor} lewat Telegram`,
            { type: "void_decided", invoice_no: res.invoice_no, decision },
          );
        } else {
          await answerCallbackQuery(cq.id, `Info: ${res?.reason || "Sudah diproses"}`);
        }
      }
      return jsonResponse({ ok: true });
    }

    // 2. Handle Interactive Text Commands
    const msg = update.message;
    if (!msg || !msg.text) {
      return jsonResponse({ ok: true });
    }

    const chatId = String(msg.chat.id);
    const cmd = String(msg.text).trim().split(" ")[0].toLowerCase().split("@")[0];

    // Cari outlet terkait chatId atau fallback outlet pertama
    const { data: matchedOutlet } = await admin
      .from("outlets")
      .select("id, name")
      .eq("telegram_chat_id", chatId)
      .maybeSingle();

    const outlet = matchedOutlet || (await admin.from("outlets").select("id, name").limit(1).maybeSingle()).data;
    if (!outlet) {
      await sendTelegramMessage(chatId, `Belum ada data toko. Chat ID Anda: <code>${chatId}</code>`);
      return jsonResponse({ ok: true });
    }

    if (cmd === "/start" || cmd === "/bantuan" || cmd === "/help") {
      await sendTelegramMessage(
        chatId,
        `<b>Bot Asisten Toko: ${outlet.name}</b>\n` +
          `Chat ID ini: <code>${chatId}</code>\n\n` +
          `Perintah tersedia:\n` +
          `/omzet - Rekap penjualan hari ini\n` +
          `/stok - Daftar produk stok menipis\n` +
          `/transaksi - 8 transaksi terbaru\n` +
          `/shift - Status shift kasir aktif\n` +
          `/bantuan - Tampilkan menu ini`,
      );
    } else if (cmd === "/omzet") {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      // Adjust roughly for WIB (UTC+7): subtract 7h from UTC midnight
      const wibStart = new Date(startOfDay.getTime() - 7 * 3600 * 1000).toISOString();

      const { data: txs } = await admin
        .from("transactions")
        .select("total_idr, payment_method, status")
        .eq("outlet_id", outlet.id)
        .eq("status", "paid")
        .gte("created_at", wibStart);

      const list = txs || [];
      const total = list.reduce((s, t) => s + Number(t.total_idr || 0), 0);
      const cash = list
        .filter((t) => t.payment_method === "cash")
        .reduce((s, t) => s + Number(t.total_idr || 0), 0);
      const nonCash = total - cash;

      await sendTelegramMessage(
        chatId,
        `<b>Rekap Omzet Hari Ini (${outlet.name})</b>\n` +
          `Jumlah Transaksi: <b>${list.length}</b>\n` +
          `Tunai: ${formatRupiah(cash)}\n` +
          `Non-Tunai / Midtrans: ${formatRupiah(nonCash)}\n` +
          `Total Omzet: <b>${formatRupiah(total)}</b>\n` +
          `Dicek: ${nowWibLabel()}`,
      );
    } else if (cmd === "/stok") {
      const { data: prods } = await admin
        .from("products")
        .select("name, sku, stock_qty, min_stock, base_unit")
        .eq("outlet_id", outlet.id)
        .eq("is_active", true)
        .order("stock_qty", { ascending: true })
        .limit(50);

      const low = (prods || []).filter((p) => Number(p.stock_qty) <= Number(p.min_stock));
      if (low.length === 0) {
        await sendTelegramMessage(chatId, `<b>Stok Aman!</b> Semua produk di ${outlet.name} di atas batas minimum.`);
      } else {
        const lines = low
          .slice(0, 20)
          .map((p) => `- ${p.name} (<code>${p.sku}</code>): <b>${p.stock_qty} ${p.base_unit}</b> (min ${p.min_stock})`)
          .join("\n");
        await sendTelegramMessage(
          chatId,
          `<b>Produk Stok Menipis (${low.length})</b>\n${lines}`,
        );
      }
    } else if (cmd === "/transaksi") {
      const { data: txs } = await admin
        .from("transactions")
        .select("invoice_no, total_idr, payment_method, status, cashier_name")
        .eq("outlet_id", outlet.id)
        .order("created_at", { ascending: false })
        .limit(8);

      const list = txs || [];
      if (list.length === 0) {
        await sendTelegramMessage(chatId, `Belum ada transaksi di ${outlet.name}.`);
      } else {
        const lines = list
          .map(
            (t) =>
              `- <code>${t.invoice_no}</code> | <b>${formatRupiah(Number(t.total_idr))}</b> | ${t.payment_method} (${t.status})`,
          )
          .join("\n");
        await sendTelegramMessage(chatId, `<b>8 Transaksi Terakhir</b>\n${lines}`);
      }
    } else if (cmd === "/shift") {
      const { data: shifts } = await admin
        .from("shifts")
        .select("cashier_name, status, opening_cash_idr, cash_sales_idr, non_cash_sales_idr, expected_cash_idr, opened_at")
        .eq("outlet_id", outlet.id)
        .order("opened_at", { ascending: false })
        .limit(3);

      const list = shifts || [];
      if (list.length === 0) {
        await sendTelegramMessage(chatId, `Belum ada data shift kasir.`);
      } else {
        const lines = list
          .map(
            (s) =>
              `- <b>${s.cashier_name}</b> [${s.status.toUpperCase()}]\n  Modal: ${formatRupiah(Number(s.opening_cash_idr))} | Tunai: ${formatRupiah(Number(s.cash_sales_idr))} | Non-Tunai: ${formatRupiah(Number(s.non_cash_sales_idr))}`,
          )
          .join("\n\n");
        await sendTelegramMessage(chatId, `<b>Status Shift Terbaru</b>\n${lines}`);
      }
    } else {
      await sendTelegramMessage(chatId, `Perintah tidak dikenal. Ketik /bantuan untuk daftar perintah.`);
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
