import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RuntimeIntegrations } from "../types/pos";

let cachedClient: SupabaseClient | null = null;
let cachedKey = "";

export function getEffectiveIntegrations(runtime?: Partial<RuntimeIntegrations>): RuntimeIntegrations {
  const envUrl = import.meta.env.VITE_SUPABASE_URL || "https://gkpiywotgnhqwgjygavk.supabase.co";
  const envAnon =
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrcGl5d290Z25ocXdnanlnYXZrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4NzAxNzAsImV4cCI6MjExMjQ0NjE3MH0.vUOQaO_OXg2VYlGn1obsw3y83ALWBzOXEEJ7e7o9v_A";
  const envMidtrans = import.meta.env.VITE_MIDTRANS_CLIENT_KEY || "";
  const envMidProd = import.meta.env.VITE_MIDTRANS_IS_PRODUCTION === "true";
  const envRepo = import.meta.env.VITE_GITHUB_REPO || "idhamkhalid24/modern_kasir";

  const supabaseUrl = (runtime?.supabaseUrl || envUrl).trim();
  const supabaseAnonKey = (runtime?.supabaseAnonKey || envAnon).trim();

  return {
    supabaseUrl,
    supabaseAnonKey,
    midtransClientKey: (runtime?.midtransClientKey || envMidtrans).trim(),
    midtransIsProduction: runtime?.midtransIsProduction ?? envMidProd,
    githubRepo: (runtime?.githubRepo || envRepo).trim(),
    printerMac: runtime?.printerMac || "",
    printerName: runtime?.printerName || "",
    printerWidthMm: runtime?.printerWidthMm || 58,
  };
}

export function isSupabaseConfigured(cfg: RuntimeIntegrations): boolean {
  return (
    Boolean(cfg.supabaseUrl) &&
    Boolean(cfg.supabaseAnonKey) &&
    !cfg.supabaseUrl.includes("YOUR_PROJECT_REF") &&
    !cfg.supabaseAnonKey.includes("your-supabase")
  );
}

export function getSupabaseClient(cfg: RuntimeIntegrations): SupabaseClient | null {
  if (!isSupabaseConfigured(cfg)) return null;
  const key = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    cachedKey = key;
  }
  return cachedClient;
}

export async function invokeEdgeFunction<T = unknown>(
  client: SupabaseClient,
  functionName: string,
  body: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null }> {
  try {
    const { data, error } = await client.functions.invoke(functionName, { body });
    if (error) {
      return { data: null, error: await readEdgeFunctionError(error) };
    }
    return { data: data as T, error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

/** Ambil pesan error asli dari body response Edge Function (bukan sekadar "non-2xx status code"). */
async function readEdgeFunctionError(error: { message: string; context?: unknown }): Promise<string> {
  const response = error.context;
  if (response instanceof Response) {
    try {
      const text = await response.clone().text();
      try {
        const parsed = JSON.parse(text) as { error?: string; message?: string; msg?: string };
        const detail = parsed.error || parsed.message || parsed.msg;
        if (detail) return `${detail} (HTTP ${response.status})`;
      } catch {
        if (text.trim()) return `${text.trim().slice(0, 200)} (HTTP ${response.status})`;
      }
      return `${error.message} (HTTP ${response.status})`;
    } catch {
      return error.message;
    }
  }
  return error.message;
}
