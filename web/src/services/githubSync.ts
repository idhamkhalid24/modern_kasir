import type { BrandConfig, VersionManifest } from "../types/pos";

export const DEFAULT_BRAND_CONFIG: BrandConfig = {
  appName: "KasirKU",
  tagline: "Aplikasi Kasir Retail & Minimarket",
  accentColor: "#0f766e",
  logoUrl: "./assets/logo-placeholder.svg",
  receiptHeader: "Terima kasih telah berbelanja",
  receiptFooter: "Simpan struk ini sebagai bukti transaksi yang sah.",
  supportTelegram: "@kasirku_support",
  githubRepo: import.meta.env.VITE_GITHUB_REPO || "idhamkhalid24/modern_kasir",
};

const WEB_VERSION_STORAGE_KEY = "tokopos_known_web_version";

export async function fetchGitHubBrandConfig(): Promise<BrandConfig> {
  try {
    const res = await fetch(`./config/brand.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return DEFAULT_BRAND_CONFIG;
    const data = (await res.json()) as Partial<BrandConfig>;
    return { ...DEFAULT_BRAND_CONFIG, ...data };
  } catch {
    return DEFAULT_BRAND_CONFIG;
  }
}

export async function fetchGitHubVersionManifest(): Promise<VersionManifest | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as VersionManifest;
  } catch {
    return null;
  }
}

export function applyBrandTheme(brand: BrandConfig): void {
  if (typeof document === "undefined") return;
  document.title = `${brand.appName} - ${brand.tagline}`;
  if (brand.accentColor && /^#[0-9a-fA-F]{6}$/.test(brand.accentColor)) {
    document.documentElement.style.setProperty("--color-accent", brand.accentColor);
  }
}

export interface UpdateCheckResult {
  manifest: VersionManifest | null;
  hasWebUpdate: boolean;
  hasApkUpdate: boolean;
  forceApkUpdate: boolean;
}

export async function checkGitHubUpdates(currentApkVersionCode: number): Promise<UpdateCheckResult> {
  const manifest = await fetchGitHubVersionManifest();
  if (!manifest) {
    return { manifest: null, hasWebUpdate: false, hasApkUpdate: false, forceApkUpdate: false };
  }

  let hasWebUpdate = false;
  if (typeof localStorage !== "undefined") {
    const known = localStorage.getItem(WEB_VERSION_STORAGE_KEY);
    if (!known) {
      localStorage.setItem(WEB_VERSION_STORAGE_KEY, manifest.webVersion);
    } else if (known !== manifest.webVersion && manifest.webVersion !== "dev-local") {
      hasWebUpdate = true;
    }
  }

  const isAndroid = currentApkVersionCode > 0;
  const hasApkUpdate = isAndroid && currentApkVersionCode < manifest.latestAndroidVersionCode;
  const forceApkUpdate =
    isAndroid &&
    (currentApkVersionCode < manifest.minAndroidVersionCode ||
      (manifest.forceUpdate && currentApkVersionCode < manifest.latestAndroidVersionCode));

  return { manifest, hasWebUpdate, hasApkUpdate, forceApkUpdate };
}

export async function applyCleanWebUpdate(newWebVersion: string): Promise<void> {
  // Bersihkan hanya CacheStorage & HTTP cache tanpa menyentuh IndexedDB / localStorage login & offline queue!
  if (typeof caches !== "undefined") {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(WEB_VERSION_STORAGE_KEY, newWebVersion);
  }
  if (typeof window !== "undefined") {
    const url = new URL(window.location.href);
    url.searchParams.set("v", newWebVersion);
    window.location.replace(url.toString());
  }
}
