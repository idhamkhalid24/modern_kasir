import type { UserRole } from "../types/pos";
import { getStatusBarAppearanceForRole } from "../utils/roles";

export interface AndroidDeviceInfo {
  isAndroidApk: boolean;
  versionCode: number;
  versionName: string;
  model: string;
  fcmToken: string;
  bluetoothEnabled: boolean;
}

export interface BluetoothPrinterDevice {
  name: string;
  address: string;
}

export interface NativeBridgeInterface {
  getDeviceInfo(): string;
  getFcmToken(): string;
  listBluetoothPrinters(): string;
  printEscPosReceipt(receiptJson: string): string;
  getCurrentLocation(): string;
  keepScreenOn(enabled: boolean): void;
  vibrate(ms: number): void;
  checkForUpdatesNow(): void;
  openApkUrl(url: string): void;
  setStatusBarColor?: (colorHex: string, lightIcons: boolean) => void;
}

declare global {
  interface Window {
    AndroidBridge?: NativeBridgeInterface;
    __onNativeLocation?: (lat: number, lng: number) => void;
    __onNativeFcmMessage?: (payloadJson: string) => void;
  }
}

export function isAndroidApk(): boolean {
  return typeof window !== "undefined" && Boolean(window.AndroidBridge);
}

export function getAndroidDeviceInfo(): AndroidDeviceInfo {
  if (isAndroidApk()) {
    try {
      const parsed = JSON.parse(window.AndroidBridge!.getDeviceInfo());
      return {
        isAndroidApk: true,
        versionCode: Number(parsed.versionCode || 1),
        versionName: String(parsed.versionName || "1.0.0"),
        model: String(parsed.model || "Android POS"),
        fcmToken: window.AndroidBridge!.getFcmToken() || "",
        bluetoothEnabled: Boolean(parsed.bluetoothEnabled),
      };
    } catch {
      return {
        isAndroidApk: true,
        versionCode: 1,
        versionName: "1.0.0",
        model: "Android WebView",
        fcmToken: "",
        bluetoothEnabled: false,
      };
    }
  }

  return {
    isAndroidApk: false,
    versionCode: 0,
    versionName: "Web PC",
    model: typeof navigator !== "undefined" ? navigator.platform || "PC Browser" : "PC",
    fcmToken: "",
    bluetoothEnabled: false,
  };
}

export function listBluetoothPrinters(): BluetoothPrinterDevice[] {
  if (!isAndroidApk()) return [];
  try {
    return JSON.parse(window.AndroidBridge!.listBluetoothPrinters()) as BluetoothPrinterDevice[];
  } catch {
    return [];
  }
}

export interface EscPosReceiptPayload {
  printerMac: string;
  paperWidthMm: 58 | 80;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  headerText: string;
  footerText: string;
  invoiceNo: string;
  dateLabel: string;
  cashierName: string;
  customerName: string;
  items: Array<{
    name: string;
    qtyLabel: string;
    priceLabel: string;
    subtotalLabel: string;
  }>;
  subtotalLabel: string;
  discountLabel: string;
  taxLabel: string;
  totalLabel: string;
  paymentLabel: string;
  paidLabel: string;
  changeLabel: string;
}

export function printEscPosThermal(payload: EscPosReceiptPayload): { ok: boolean; message: string } {
  if (isAndroidApk()) {
    try {
      const raw = window.AndroidBridge!.printEscPosReceipt(JSON.stringify(payload));
      return JSON.parse(raw) as { ok: boolean; message: string };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
  if (typeof window !== "undefined" && typeof window.print === "function") {
    window.print();
    return { ok: true, message: "Dialog cetak browser dibuka (PC)" };
  }
  return { ok: false, message: "Printer tidak tersedia" };
}

export async function getDeviceGpsCoordinates(): Promise<{
  lat?: number;
  lng?: number;
  label: string;
}> {
  if (isAndroidApk()) {
    try {
      const parsed = JSON.parse(window.AndroidBridge!.getCurrentLocation());
      if (parsed.lat && parsed.lng) {
        return {
          lat: Number(parsed.lat),
          lng: Number(parsed.lng),
          label: `${Number(parsed.lat).toFixed(5)}, ${Number(parsed.lng).toFixed(5)}`,
        };
      }
    } catch {
      // fall through to web geolocation
    }
  }

  if (typeof navigator !== "undefined" && "geolocation" in navigator) {
    const readPosition = (highAccuracy: boolean, timeout: number, maximumAge: number) =>
      new Promise<{ lat?: number; lng?: number; label: string }>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              label: `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`,
            }),
          (err) => reject(err),
          { enableHighAccuracy: highAccuracy, timeout, maximumAge },
        );
      });

    try {
      return await readPosition(true, 8000, 0);
    } catch {
      try {
        return await readPosition(false, 15000, 30000);
      } catch {
        return { label: "Lokasi tidak diizinkan / GPS mati" };
      }
    }
  }

  return { label: "GPS tidak tersedia" };
}

export function setKeepScreenOn(enabled: boolean): void {
  if (isAndroidApk()) {
    window.AndroidBridge!.keepScreenOn(enabled);
  }
}

export function triggerNativeCheckUpdates(): void {
  if (isAndroidApk()) {
    window.AndroidBridge!.checkForUpdatesNow();
  }
}

export function openExternalApkDownload(url: string): void {
  if (isAndroidApk()) {
    window.AndroidBridge!.openApkUrl(url);
  } else if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function syncStatusBarForRole(role: UserRole | undefined): void {
  const appearance = getStatusBarAppearanceForRole(role);
  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", appearance.themeColor);
    }
  }
  if (isAndroidApk() && typeof window.AndroidBridge?.setStatusBarColor === "function") {
    window.AndroidBridge.setStatusBarColor(appearance.nativeColorHex, appearance.lightIcons);
  }
}
