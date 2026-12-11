package com.modernkasir.aji

import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothManager
import android.content.Context
import android.location.LocationManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.WindowManager
import android.webkit.JavascriptInterface
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.nio.charset.Charset
import java.util.UUID

class AndroidBridge(
    private val activity: Activity,
    private val updateManager: UpdateManager
) {
    @Volatile
    private var cachedFcmToken: String = ""

    init {
        refreshFcmToken()
    }

    private fun refreshFcmToken() {
        try {
            if (FirebaseApp.getApps(activity).isNotEmpty()) {
                FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                    cachedFcmToken = token ?: ""
                }
            }
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun getDeviceInfo(): String {
        val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val btEnabled = btManager?.adapter?.isEnabled == true
        return JSONObject().apply {
            put("versionCode", BuildConfig.VERSION_CODE)
            put("versionName", BuildConfig.VERSION_NAME)
            put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("bluetoothEnabled", btEnabled)
        }.toString()
    }

    @JavascriptInterface
    fun getFcmToken(): String {
        if (cachedFcmToken.isBlank()) {
            refreshFcmToken()
        }
        return cachedFcmToken
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun listBluetoothPrinters(): String {
        val arr = JSONArray()
        if (!PermissionHelper.hasBluetoothConnect(activity)) {
            return arr.toString()
        }
        try {
            val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val bonded = btManager?.adapter?.bondedDevices ?: emptySet()
            for (dev in bonded) {
                arr.put(
                    JSONObject().apply {
                        put("name", dev.name ?: "Bluetooth Device")
                        put("address", dev.address)
                    }
                )
            }
        } catch (_: Exception) {
        }
        return arr.toString()
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun printEscPosReceipt(receiptJson: String): String {
        if (!PermissionHelper.hasBluetoothConnect(activity)) {
            return JSONObject().apply {
                put("ok", false)
                put("message", "Izin Bluetooth belum diberikan")
            }.toString()
        }

        return try {
            val json = JSONObject(receiptJson)
            val mac = json.optString("printerMac", "")
            val widthChars = if (json.optInt("paperWidthMm", 58) >= 80) 48 else 32
            val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = btManager?.adapter
                ?: return JSONObject().apply {
                    put("ok", false)
                    put("message", "Bluetooth tidak tersedia di perangkat")
                }.toString()

            val targetDevice = if (mac.isNotBlank()) {
                adapter.getRemoteDevice(mac)
            } else {
                adapter.bondedDevices.firstOrNull()
            } ?: return JSONObject().apply {
                put("ok", false)
                put("message", "Belum ada printer Bluetooth dipilih/terpasang")
            }.toString()

            val sppUuid = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
            val socket = targetDevice.createRfcommSocketToServiceRecord(sppUuid)
            adapter.cancelDiscovery()
            socket.connect()

            val out: OutputStream = socket.outputStream
            val bytes = buildEscPosBytes(json, widthChars)
            out.write(bytes)
            out.flush()
            socket.close()

            JSONObject().apply {
                put("ok", true)
                put("message", "Struk dicetak ke ${targetDevice.name}")
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("message", "Gagal cetak Bluetooth: ${e.message}")
            }.toString()
        }
    }

    private fun buildEscPosBytes(json: JSONObject, width: Int): ByteArray {
        val sb = StringBuilder()
        val line = "-".repeat(width)

        fun row(left: String, right: String): String {
            val space = (width - left.length - right.length).coerceAtLeast(1)
            return left + " ".repeat(space) + right
        }

        sb.append(json.optString("storeName", "TOKO")).append("\n")
        val addr = json.optString("storeAddress", "")
        if (addr.isNotBlank()) sb.append(addr).append("\n")
        val phone = json.optString("storePhone", "")
        if (phone.isNotBlank()) sb.append("Telp: ").append(phone).append("\n")
        sb.append(line).append("\n")
        sb.append(row("Nota", json.optString("invoiceNo", ""))).append("\n")
        sb.append(row("Tgl", json.optString("dateLabel", ""))).append("\n")
        sb.append(row("Kasir", json.optString("cashierName", ""))).append("\n")
        sb.append(row("Pelanggan", json.optString("customerName", "Umum"))).append("\n")
        sb.append(line).append("\n")

        val items = json.optJSONArray("items") ?: JSONArray()
        for (i in 0 until items.length()) {
            val item = items.getJSONObject(i)
            sb.append(item.optString("name", "")).append("\n")
            val qtyLabel = item.optString("qtyLabel", "")
            val priceLabel = item.optString("priceLabel", "")
            val left = if (priceLabel.isNotBlank()) "$qtyLabel x $priceLabel" else qtyLabel
            val right = item.optString("subtotalLabel", "")
            sb.append(if (right.isNotBlank()) row(left, right) else left).append("\n")
        }

        sb.append(line).append("\n")
        sb.append(row("Subtotal", json.optString("subtotalLabel", ""))).append("\n")
        sb.append(row("Diskon", json.optString("discountLabel", "Rp 0"))).append("\n")
        sb.append(row("TOTAL", json.optString("totalLabel", ""))).append("\n")
        sb.append(row("Bayar (${json.optString("paymentLabel", "")})", json.optString("paidLabel", ""))).append("\n")
        sb.append(row("Kembali", json.optString("changeLabel", "Rp 0"))).append("\n")
        sb.append(line).append("\n")
        val footer = json.optString("footerText", "Terima kasih!")
        sb.append(footer).append("\n\n\n")

        val initCmd = byteArrayOf(0x1B, 0x40) // ESC @ Initialize
        val cutCmd = byteArrayOf(0x1D, 0x56, 0x41, 0x10) // GS V A partial cut
        val textBytes = sb.toString().toByteArray(Charset.forName("UTF-8"))
        return initCmd + textBytes + cutCmd
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun getCurrentLocation(): String {
        if (!PermissionHelper.hasLocationPermission(activity)) {
            return "{}"
        }
        return try {
            val lm = activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val loc = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            if (loc != null) {
                JSONObject().apply {
                    put("lat", loc.latitude)
                    put("lng", loc.longitude)
                }.toString()
            } else "{}"
        } catch (_: Exception) {
            "{}"
        }
    }

    @JavascriptInterface
    fun keepScreenOn(enabled: Boolean) {
        activity.runOnUiThread {
            if (enabled) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    @JavascriptInterface
    fun vibrate(ms: Long) {
        try {
            val duration = ms.coerceIn(20L, 1000L)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(
                    VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE)
                )
            } else {
                @Suppress("DEPRECATION")
                val v = activity.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    v.vibrate(duration)
                }
            }
        } catch (_: Exception) {
        }
    }

    @JavascriptInterface
    fun checkForUpdatesNow() {
        updateManager.checkGitHubUpdates(showUpToDateToast = true)
    }

    @JavascriptInterface
    fun openApkUrl(url: String) {
        activity.runOnUiThread {
            updateManager.downloadAndInstallApk(url)
        }
    }

    @JavascriptInterface
    fun setStatusBarColor(colorHex: String, lightIcons: Boolean) {
        activity.runOnUiThread {
            (activity as? MainActivity)?.applyStatusBarAppearance(colorHex, lightIcons)
        }
    }
}
