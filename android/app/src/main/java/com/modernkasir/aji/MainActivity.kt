package com.modernkasir.aji

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import org.json.JSONObject
import java.lang.ref.WeakReference

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var updateManager: UpdateManager
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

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

        PermissionHelper.requestMissingPermissions(this)

        swipeRefresh = SwipeRefreshLayout(this)
        webView = WebView(this)
        swipeRefresh.addView(webView)
        setContentView(swipeRefresh)

        activeWebViewRef = WeakReference(webView)
        updateManager = UpdateManager(this, webView)

        configureWebView()
        loadAppUrl()

        swipeRefresh.setOnRefreshListener {
            updateManager.checkGitHubUpdates(showUpToDateToast = false)
            webView.reload()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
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

                // Buka link Midtrans / eksternal / APK GitHub secara tepat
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

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                super.onPageFinished(view, url)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                swipeRefresh.isRefreshing = false
                if (request?.isForMainFrame == true) {
                    loadFallbackScreen(error?.description?.toString() ?: "Tidak ada koneksi")
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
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

    private fun loadAppUrl() {
        val url = BuildConfig.GITHUB_APP_URL
        if (url.contains("YOUR_GITHUB_USER")) {
            // Jika aset lokal di-bundle ke android_asset/www/index.html, pakai sebagai fallback
            val hasBundledAssets = try {
                assets.list("www")?.contains("index.html") == true
            } catch (_: Exception) {
                false
            }
            if (hasBundledAssets) {
                webView.loadUrl("file:///android_asset/www/index.html")
            } else {
                loadFallbackScreen("URL GitHub Pages belum diisi di android/gradle.properties (GITHUB_APP_URL).")
            }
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
                <h2>KasirKU Offline / Belum Terkonfigurasi</h2>
                <p style="font-size:14px;color:#475569;">$reason</p>
                <button onclick="location.href='${BuildConfig.GITHUB_APP_URL}'">Muat Ulang dari GitHub</button>
              </div>
            </body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
