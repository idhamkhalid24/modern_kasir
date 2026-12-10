import { Download, RefreshCw, ShieldAlert } from "lucide-react";
import { usePos } from "../context/PosContext";
import { openExternalApkDownload } from "../services/androidBridge";

export function ForceUpdateBanner() {
  const { updateState, deviceInfo, applyWebOtaUpdate } = usePos();
  const { manifest, forceApkUpdate, hasApkUpdate, hasWebUpdate } = updateState;

  return (
    <>
      {/* Popup Wajib Update APK Android (Non-dismissible) */}
      {forceApkUpdate && manifest && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-pop">
            <div className="mb-3 flex items-center gap-3 text-danger">
              <div className="rounded-full bg-red-100 p-2.5">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-text">Update Aplikasi Wajib Tersedia</h2>
                <p className="text-xs text-text-muted">
                  Versi Anda: v{deviceInfo.versionName} (Build {deviceInfo.versionCode}) -&gt; Terbaru: v
                  {manifest.latestAndroidVersionName} (Build {manifest.latestAndroidVersionCode})
                </p>
              </div>
            </div>

            <div className="mb-4 rounded-md bg-bg p-3 text-sm text-text">
              <div className="mb-1 text-xs font-semibold uppercase text-text-muted">
                Catatan Pembaruan
              </div>
              <p>{manifest.changelog || "Pembaruan keamanan dan fitur penting."}</p>
            </div>

            <button
              type="button"
              onClick={() => openExternalApkDownload(manifest.apkDownloadUrl)}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-3 text-sm font-bold text-on-accent hover:opacity-95"
            >
              <Download className="h-4 w-4" />
              <span>Download & Update APK dari GitHub</span>
            </button>
          </div>
        </div>
      )}

      {/* Banner Update Opsional APK atau Web OTA */}
      {!forceApkUpdate && (hasApkUpdate || hasWebUpdate) && manifest && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-accent px-4 py-2 text-xs text-on-accent">
          <div className="font-medium">
            {hasApkUpdate
              ? `Versi APK baru v${manifest.latestAndroidVersionName} tersedia di GitHub.`
              : `Update codingan/aset GitHub terbaru (${manifest.webVersion}) siap diterapkan tanpa hapus data & cache.`}
          </div>
          <div className="flex items-center gap-2">
            {hasWebUpdate && (
              <button
                type="button"
                onClick={applyWebOtaUpdate}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-accent"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Muat Ulang Sekarang</span>
              </button>
            )}
            {hasApkUpdate && (
              <button
                type="button"
                onClick={() => openExternalApkDownload(manifest.apkDownloadUrl)}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-accent"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh APK</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
