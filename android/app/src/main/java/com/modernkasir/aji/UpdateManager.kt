package com.modernkasir.aji

import android.app.Activity
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.webkit.WebView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class UpdateManager(
    private val activity: Activity,
    private val webView: WebView
) {
    private val executor = Executors.newSingleThreadExecutor()
    private val prefs = activity.getSharedPreferences("kasirku_ota_prefs", Context.MODE_PRIVATE)
    private var forceDialogShown = false

    fun checkGitHubUpdates(showUpToDateToast: Boolean = false) {
        val versionUrl = BuildConfig.GITHUB_VERSION_URL
        if (versionUrl.contains("YOUR_GITHUB_USER")) {
            return
        }

        executor.execute {
            try {
                val urlWithBust = "$versionUrl?t=${System.currentTimeMillis()}"
                val conn = (URL(urlWithBust).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 7000
                    readTimeout = 7000
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate")
                    setRequestProperty("Pragma", "no-cache")
                }

                if (conn.responseCode != 200) return@execute
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)

                val remoteWebVersion = json.optString("webVersion", "")
                val latestCode = json.optInt("latestAndroidVersionCode", 1)
                val minCode = json.optInt("minAndroidVersionCode", 1)
                val latestName = json.optString("latestAndroidVersionName", "1.0.0")
                val forceFlag = json.optBoolean("forceUpdate", false)
                val apkUrl = json.optString("apkDownloadUrl", "")
                val changelog = json.optString("changelog", "Pembaruan aplikasi tersedia.")

                val currentCode = BuildConfig.VERSION_CODE
                val mustForceUpdate =
                    currentCode < minCode || (forceFlag && currentCode < latestCode)

                activity.runOnUiThread {
                    // 1. Cek Popup Wajib Update APK dari GitHub
                    if (mustForceUpdate && apkUrl.isNotBlank() && !forceDialogShown) {
                        showForceUpdateDialog(latestName, latestCode, changelog, apkUrl)
                        return@runOnUiThread
                    }

                    // 2. Cek Auto-Update Web/Asset GitHub tanpa hapus data & cache login/IndexedDB
                    val lastKnownWeb = prefs.getString("last_web_version", null)
                    if (remoteWebVersion.isNotBlank() && remoteWebVersion != "dev-local") {
                        if (lastKnownWeb == null) {
                            prefs.edit().putString("last_web_version", remoteWebVersion).apply()
                        } else if (lastKnownWeb != remoteWebVersion) {
                            prefs.edit().putString("last_web_version", remoteWebVersion).apply()
                            // Bersihkan HANYA HTTP cache WebView; WebStorage (IndexedDB/Auth/Offline Queue) tetap aman!
                            webView.clearCache(true)
                            val sep = if (BuildConfig.GITHUB_APP_URL.contains("?")) "&" else "?"
                            webView.loadUrl("${BuildConfig.GITHUB_APP_URL}${sep}v=$remoteWebVersion")
                            Toast.makeText(
                                activity,
                                "Aplikasi diperbarui otomatis ke versi GitHub ($remoteWebVersion)",
                                Toast.LENGTH_SHORT
                            ).show()
                            return@runOnUiThread
                        }
                    }

                    if (showUpToDateToast) {
                        Toast.makeText(activity, "Aplikasi sudah versi terbaru", Toast.LENGTH_SHORT).show()
                    }
                }
            } catch (_: Exception) {
                // Offline atau timeout: tetap biarkan POS berjalan dari cache lokal / IndexedDB
            }
        }
    }

    private fun showForceUpdateDialog(
        latestName: String,
        latestCode: Int,
        changelog: String,
        apkUrl: String
    ) {
        forceDialogShown = true
        val dialog = AlertDialog.Builder(activity)
            .setTitle("Update Wajib Tersedia (v$latestName)")
            .setMessage(
                "Versi terpasang: v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})\n" +
                    "Versi terbaru: v$latestName (Build $latestCode)\n\n" +
                    "Pembaruan:\n$changelog\n\n" +
                    "Silakan perbarui aplikasi untuk melanjutkan operasional kasir."
            )
            .setCancelable(false)
            .setPositiveButton("Download & Update APK", null)
            .create()

        dialog.setCanceledOnTouchOutside(false)
        dialog.show()

        // Override click listener agar dialog wajib tidak tertutup saat proses unduh dimulai
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            downloadAndInstallApk(apkUrl)
        }
    }

    fun downloadAndInstallApk(apkUrl: String) {
        if (apkUrl.isBlank()) return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !activity.packageManager.canRequestPackageInstalls()
            ) {
                Toast.makeText(
                    activity,
                    "Izinkan instalasi dari sumber aplikasi ini lalu tekan tombol update lagi",
                    Toast.LENGTH_LONG
                ).show()
                val permIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}")
                )
                activity.startActivity(permIntent)
                return
            }

            val destFile = File(
                activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
                "kasirku-update.apk"
            )
            if (destFile.exists()) destFile.delete()

            val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val req = DownloadManager.Request(Uri.parse(apkUrl)).apply {
                setTitle("Mengunduh Update ${activity.getString(R.string.app_name)}")
                setDescription("Mengunduh file APK terbaru dari GitHub...")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationUri(Uri.fromFile(destFile))
                setMimeType("application/vnd.android.package-archive")
            }

            val downloadId = dm.enqueue(req)
            Toast.makeText(activity, "Mengunduh APK dari GitHub...", Toast.LENGTH_SHORT).show()

            val receiver = object : BroadcastReceiver() {
                override fun onReceive(ctx: Context?, intent: Intent?) {
                    val id = intent?.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L) ?: -1L
                    if (id == downloadId) {
                        try {
                            activity.unregisterReceiver(this)
                        } catch (_: Exception) {
                        }
                        launchApkInstaller(destFile)
                    }
                }
            }
            ContextCompat.registerReceiver(
                activity,
                receiver,
                IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
                ContextCompat.RECEIVER_EXPORTED
            )
        } catch (_: Exception) {
            // Fallback buka link APK di browser jika DownloadManager dibatasi
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)))
        }
    }

    private fun launchApkInstaller(apkFile: File) {
        if (!apkFile.exists()) return
        val contentUri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(installIntent)
    }
}
