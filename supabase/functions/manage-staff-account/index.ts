import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

const ALLOWED_ROLES = new Set(["owner", "manager", "cashier", "warehouse"]);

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

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData, error: callerErr } = await userClient.auth.getUser();
    if (callerErr || !callerData.user) {
      return jsonResponse({ error: "Sesi login tidak valid" }, 401);
    }

    const body = await req.json();
    const outletId = String(body.outlet_id || "").trim();
    const fullName = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const phone = String(body.phone || "").trim();
    const role = String(body.role || "cashier").trim();
    const pinCode = String(body.pin_code || "1234").trim();

    if (!outletId || !fullName || !email || password.length < 6) {
      return jsonResponse(
        { error: "outlet_id, nama lengkap, email, dan password minimal 6 karakter wajib diisi" },
        400,
      );
    }
    if (!ALLOWED_ROLES.has(role)) {
      return jsonResponse({ error: "Role tidak valid" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRole);

    // Pastikan pemanggil adalah Owner outlet atau Manager aktif pada outlet tersebut
    const { data: outlet } = await admin
      .from("outlets")
      .select("id, owner_id")
      .eq("id", outletId)
      .maybeSingle();

    if (!outlet) {
      return jsonResponse({ error: "Outlet tidak ditemukan" }, 404);
    }

    let isAuthorized = outlet.owner_id === callerData.user.id;
    if (!isAuthorized) {
      const { data: callerProfile } = await admin
        .from("profiles")
        .select("role, is_active")
        .eq("outlet_id", outletId)
        .eq("user_id", callerData.user.id)
        .maybeSingle();
      if (callerProfile?.is_active && ["owner", "manager"].includes(callerProfile.role)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return jsonResponse({ error: "Hanya Owner atau Manager yang dapat membuat akun staf" }, 403);
    }

    // Buat akun Auth Supabase untuk karyawan (atau gunakan akun yang sudah ada)
    let staffUserId = "";
    const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });

    if (createdAuth?.user) {
      staffUserId = createdAuth.user.id;
    } else if (createErr && createErr.message.toLowerCase().includes("already")) {
      const { data: listRes } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const existing = listRes?.users?.find((u) => (u.email || "").toLowerCase() === email);
      if (!existing) {
        return jsonResponse({ error: createErr.message }, 400);
      }
      staffUserId = existing.id;
      await admin.auth.admin.updateUserById(staffUserId, {
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role },
      });
    } else if (createErr) {
      return jsonResponse({ error: createErr.message }, 400);
    }

    // Cek apakah profil email ini sudah ada di outlet
    const { data: existingProf } = await admin
      .from("profiles")
      .select("id")
      .eq("outlet_id", outletId)
      .ilike("email", email)
      .maybeSingle();

    let profileRow;
    if (existingProf) {
      const { data, error } = await admin
        .from("profiles")
        .update({
          user_id: staffUserId,
          full_name: fullName,
          email,
          phone,
          role,
          pin_code: pinCode,
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingProf.id)
        .select()
        .single();
      if (error) return jsonResponse({ error: error.message }, 400);
      profileRow = data;
    } else {
      const { data, error } = await admin
        .from("profiles")
        .insert({
          user_id: staffUserId,
          outlet_id: outletId,
          full_name: fullName,
          email,
          phone,
          role,
          pin_code: pinCode,
          is_active: true,
        })
        .select()
        .single();
      if (error) return jsonResponse({ error: error.message }, 400);
      profileRow = data;
    }

    return jsonResponse({ ok: true, profile: profileRow, user_id: staffUserId });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500);
  }
});
