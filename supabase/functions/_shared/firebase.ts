import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface ServiceAccount {
  project_id: string;
  private_key: string;
  client_email: string;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const raw = atob(cleaned);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    buf[i] = raw.charCodeAt(i);
  }
  return buf.buffer;
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    }),
  );

  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput),
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    throw new Error(tokenData.error_description || "Failed to fetch Firebase OAuth2 token");
  }
  return tokenData.access_token as string;
}

export async function sendFcmToOutlet(
  outletId: string,
  title: string,
  body: string,
  dataPayload: Record<string, string> = {},
): Promise<{ sent: number; failed: number; skipped?: string }> {
  const rawSa = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!rawSa) {
    return { sent: 0, failed: 0, skipped: "FIREBASE_SERVICE_ACCOUNT_JSON belum diset" };
  }

  let sa: ServiceAccount;
  try {
    sa = JSON.parse(rawSa);
  } catch {
    return { sent: 0, failed: 0, skipped: "FIREBASE_SERVICE_ACCOUNT_JSON tidak valid" };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRole);

  const { data: tokens } = await admin
    .from("fcm_tokens")
    .select("token")
    .eq("outlet_id", outletId);

  if (!tokens || tokens.length === 0) {
    return { sent: 0, failed: 0, skipped: "Belum ada perangkat terdaftar" };
  }

  const accessToken = await getGoogleAccessToken(sa);
  let sent = 0;
  let failed = 0;

  for (const row of tokens) {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: row.token,
            notification: { title, body },
            data: dataPayload,
            android: {
              priority: "HIGH",
              notification: { channel_id: "pos_alerts" },
            },
          },
        }),
      },
    );
    if (res.ok) {
      sent++;
    } else {
      failed++;
      const errBody = await res.json().catch(() => ({}));
      const errMsg = JSON.stringify(errBody);
      if (errMsg.includes("UNREGISTERED") || errMsg.includes("INVALID_ARGUMENT")) {
        await admin.from("fcm_tokens").delete().eq("token", row.token);
      }
    }
  }

  return { sent, failed };
}
