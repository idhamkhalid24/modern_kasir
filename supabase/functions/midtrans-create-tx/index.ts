import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing authorization header" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const midtransServerKey = Deno.env.get("MIDTRANS_SERVER_KEY");
    const isProd = Deno.env.get("MIDTRANS_IS_PRODUCTION") === "true";

    if (!midtransServerKey) {
      return jsonResponse({ error: "MIDTRANS_SERVER_KEY belum dikonfigurasi di Supabase Secrets" }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse({ error: "Sesi login tidak valid" }, 401);
    }

    const body = await req.json();
    const { transaction_id, invoice_no, amount_idr, payment_type, customer_name, customer_email } = body;

    if (!transaction_id || !amount_idr || amount_idr <= 0) {
      return jsonResponse({ error: "Parameter transaksi Midtrans tidak lengkap" }, 400);
    }

    const orderId = `${invoice_no || "POS"}-${Date.now()}`;
    const authString = btoa(`${midtransServerKey}:`);

    if (payment_type === "qris") {
      // Midtrans Core API QRIS dinamis
      const coreBase = isProd ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";
      const chargeRes = await fetch(`${coreBase}/v2/charge`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${authString}`,
        },
        body: JSON.stringify({
          payment_type: "qris",
          transaction_details: {
            order_id: orderId,
            gross_amount: Math.round(amount_idr),
          },
          customer_details: {
            first_name: customer_name || "Pelanggan Toko",
            email: customer_email || "pelanggan@toko.local",
          },
        }),
      });
      const chargeData = await chargeRes.json();
      if (!chargeRes.ok || (chargeData.status_code && !["200", "201"].includes(chargeData.status_code))) {
        return jsonResponse({ error: chargeData.status_message || "Midtrans QRIS gagal", raw: chargeData }, 400);
      }

      const qrAction = (chargeData.actions || []).find((a: { name: string; url: string }) =>
        a.name === "generate-qr-code" || a.name === "generate-qr-code-v2"
      );
      const qrisUrl = qrAction?.url || "";

      const admin = createClient(supabaseUrl, serviceRole);
      await admin
        .from("payments")
        .update({
          midtrans_order_id: orderId,
          midtrans_qris_url: qrisUrl,
        })
        .eq("transaction_id", transaction_id)
        .eq("provider", "midtrans_qris");

      return jsonResponse({
        order_id: orderId,
        payment_type: "qris",
        qris_url: qrisUrl,
        qr_string: chargeData.qr_string || "",
      });
    }

    // Default: Midtrans Snap (mendukung QRIS, GoPay, ShopeePay, VA, Kartu)
    const snapBase = isProd ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com";
    const snapRes = await fetch(`${snapBase}/snap/v1/transactions`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${authString}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: orderId,
          gross_amount: Math.round(amount_idr),
        },
        customer_details: {
          first_name: customer_name || "Pelanggan Toko",
          email: customer_email || "pelanggan@toko.local",
        },
      }),
    });

    const snapData = await snapRes.json();
    if (!snapRes.ok || !snapData.token) {
      return jsonResponse({ error: snapData.error_messages?.join(", ") || "Midtrans Snap gagal", raw: snapData }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRole);
    await admin
      .from("payments")
      .update({
        midtrans_order_id: orderId,
        midtrans_snap_token: snapData.token,
        midtrans_redirect_url: snapData.redirect_url,
      })
      .eq("transaction_id", transaction_id)
      .in("provider", ["midtrans_snap", "midtrans_qris"]);

    return jsonResponse({
      order_id: orderId,
      payment_type: "snap",
      snap_token: snapData.token,
      redirect_url: snapData.redirect_url,
    });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
