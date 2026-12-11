package com.modernkasir.aji

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.lang.ref.WeakReference

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var statusBarScrim: View
    private lateinit var webView: WebView
    private lateinit var updateManager: UpdateManager
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var lastBackPressedMs: Long = 0L
    private var defaultStatusBarColor: Int = Color.TRANSPARENT
    private var defaultLightStatusBars: Boolean = false

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
            val result = WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data)
            fileUploadCallback?.onReceiveValue(result)
            fileUploadCallback = null
        }

    companion object {
        private var activeWebViewRef: WeakReference<WebView>? = null

        fun dispatchFcmToWebView(payloadJson: String) {
            val wv = activeWebViewRef?.get() ?: return
            val escaped = JSONObject.quote(payloadJson)
            wv.post {
                wv.evaluateJavascript("window.__onNativeFcmMessage && window.__onNativeFcmMessage($escaped);", null)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        @Suppress("DEPRECATION")
        defaultStatusBarColor = window.statusBarColor
        defaultLightStatusBars = WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars

        PermissionHelper.requestMissingPermissions(this)

        rootContainer = FrameLayout(this)
        statusBarScrim = View(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                Gravity.TOP
            )
        }
        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        rootContainer.addView(statusBarScrim)
        rootContainer.addView(webView)
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            // Isi area status bar edge-to-edge (Android 15+) agar warna bisa berubah mengikuti role Kasir/Owner
            (statusBarScrim.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                if (lp.height != bars.top) {
                    lp.height = bars.top
                    statusBarScrim.layoutParams = lp
                }
            }
            (webView.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                if (lp.leftMargin != bars.left ||
                    lp.topMargin != bars.top ||
                    lp.rightMargin != bars.right ||
                    lp.bottomMargin != bars.bottom
                ) {
                    lp.setMargins(bars.left, bars.top, bars.right, bars.bottom)
                    webView.layoutParams = lp
                }
            }
            insets
        }

        activeWebViewRef = WeakReference(webView)
        updateManager = UpdateManager(this, webView)

        configureWebView()
        loadAppUrl()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressedMs < 2000L) {
                        finish()
                    } else {
                        lastBackPressedMs = now
                        Toast.makeText(
                            this@MainActivity,
                            "Geser atau tekan kembali sekali lagi untuk keluar",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        updateManager.checkGitHubUpdates(showUpToDateToast = false)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.setGeolocationEnabled(true)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.cacheMode = WebSettings.LOAD_DEFAULT

        webView.addJavascriptInterface(AndroidBridge(this, updateManager), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                val ghHost = Uri.parse(BuildConfig.GITHUB_APP_URL).host
                val reqHost = request.url.host

                if (url.endsWith(".apk")) {
                    updateManager.downloadAndInstallApk(url)
                    return true
                }
                if (reqHost != null && ghHost != null && reqHost != ghHost &&
                    !reqHost.contains("supabase.co") && !reqHost.contains("midtrans.com")
                ) {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    return true
                }
                return false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    loadFallbackScreen(error?.description?.toString() ?: "Tidak ada koneksi internet")
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                if (PermissionHelper.hasLocationPermission(this@MainActivity)) {
                    callback?.invoke(origin, true, false)
                } else {
                    PermissionHelper.requestMissingPermissions(this@MainActivity)
                    callback?.invoke(origin, false, false)
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.let {
                    if (PermissionHelper.hasCameraPermission(this@MainActivity)) {
                        it.grant(it.resources)
                    } else {
                        PermissionHelper.requestMissingPermissions(this@MainActivity)
                        it.deny()
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: return false
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }
    }

    fun applyStatusBarAppearance(colorHex: String?, lightIcons: Boolean) {
        val trimmed = colorHex?.trim().orEmpty()
        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        if (trimmed.isEmpty()) {
            statusBarScrim.setBackgroundColor(Color.TRANSPARENT)
            @Suppress("DEPRECATION")
            window.statusBarColor = defaultStatusBarColor
            insetsController.isAppearanceLightStatusBars = defaultLightStatusBars
            return
        }
        try {
            val parsedColor = Color.parseColor(trimmed)
            statusBarScrim.setBackgroundColor(parsedColor)
            @Suppress("DEPRECATION")
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
            @Suppress("DEPRECATION")
            window.statusBarColor = parsedColor
            insetsController.isAppearanceLightStatusBars = lightIcons
        } catch (_: IllegalArgumentException) {
            statusBarScrim.setBackgroundColor(Color.TRANSPARENT)
        }
    }

    private fun loadAppUrl() {
        val url = BuildConfig.GITHUB_APP_URL
        if (url.contains("YOUR_GITHUB_USER")) {
            loadFallbackScreen("URL GitHub Pages belum diisi di android/gradle.properties (GITHUB_APP_URL).")
            return
        }
        webView.loadUrl(url)
        updateManager.checkGitHubUpdates(showUpToDateToast = false)
    }

    private fun loadFallbackScreen(reason: String) {
        val html = """
            <!doctype html>
            <html lang="id">
            <head><meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
              body{font-family:sans-serif;background:#f8fafc;color:#0f172a;padding:24px;text-align:center;}
              .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;max-width:420px;margin:40px auto;}
              button{background:#0f766e;color:#fff;border:none;border-radius:8px;padding:12px 20px;font-weight:bold;margin-top:16px;}
            </style></head>
            <body>
              <div class="card">
                <h2>KasirKU Offline / Gagal Memuat</h2>
                <p style="font-size:14px;color:#475569;">$reason</p>
                <button onclick="location.href='${BuildConfig.GITHUB_APP_URL}'">Muat Ulang dari GitHub</button>
              </div>
            </body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
