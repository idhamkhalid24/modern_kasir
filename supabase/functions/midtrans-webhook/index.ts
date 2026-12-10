import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { formatRupiah, jsonResponse, nowWibLabel } from "../_shared/cors.ts";
import { sendTelegramMessage } from "../_shared/telegram.ts";
import { sendFcmToOutlet } from "../_shared/firebase.ts";

async function sha512Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

serve(async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const payload = await req.json();
    const serverKey = Deno.env.get("MIDTRANS_SERVER_KEY") || "";
    const { order_id, status_code, gross_amount, signature_key, transaction_status, fraud_status } = payload;

    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return jsonResponse({ error: "Payload webhook Midtrans tidak lengkap" }, 400);
    }

    const expectedSig = await sha512Hex(`${order_id}${status_code}${gross_amount}${serverKey}`);
    if (expectedSig !== signature_key) {
      return jsonResponse({ error: "Invalid Midtrans signature" }, 403);
    }

    let mappedStatus = "pending";
    if (
      transaction_status === "settlement" ||
      (transaction_status === "capture" && fraud_status === "accept")
    ) {
      mappedStatus = "settled";
    } else if (["deny", "cancel"].includes(transaction_status)) {
      mappedStatus = "failed";
    } else if (transaction_status === "expire") {
      mappedStatus = "expired";
    } else if (transaction_status === "refund") {
      mappedStatus = "refunded";
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRole);

    const { data: rpcRes, error: rpcErr } = await admin.rpc("finalize_midtrans_payment", {
      p_midtrans_order_id: order_id,
      p_new_status: mappedStatus,
      p_raw_webhook: payload,
    });

    if (rpcErr) {
      return jsonResponse({ error: rpcErr.message }, 500);
    }

    if (mappedStatus === "settled" && rpcRes?.ok && !rpcRes?.already_settled) {
      const outletId = rpcRes.outlet_id as string;
      const invoiceNo = rpcRes.invoice_no as string;
      const totalIdr = Number(rpcRes.total_idr || 0);

      const { data: outlet } = await admin
        .from("outlets")
        .select("name, telegram_chat_id")
        .eq("id", outletId)
        .maybeSingle();

      const msg =
        `<b>Pembayaran Midtrans Lunas</b>\n` +
        `Toko: ${outlet?.name || "-"}\n` +
        `Nota: <code>${invoiceNo}</code>\n` +
        `Nominal: <b>${formatRupiah(totalIdr)}</b>\n` +
        `Metode: ${(payload.payment_type || "midtrans").toUpperCase()}\n` +
        `Waktu: ${nowWibLabel()}`;

      await sendTelegramMessage(outlet?.telegram_chat_id || "", msg);
      await sendFcmToOutlet(
        outletId,
        `Pembayaran Lunas: ${invoiceNo}`,
        `Midtrans sebesar ${formatRupiah(totalIdr)} telah diterima.`,
        { type: "midtrans_paid", invoice_no: invoiceNo },
      );
    }

    return jsonResponse({ ok: true, result: rpcRes });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
