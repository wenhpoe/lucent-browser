package com.lucent.browser.webview

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import com.lucent.browser.data.AdBlocker
import java.io.ByteArrayInputStream

interface WebViewCallbacks {
    fun onTabUrlChanged(tabId: String, url: String)
    fun onTabTitleChanged(tabId: String, title: String)
    fun onTabLoadingChanged(tabId: String, loading: Boolean, progress: Int)
    fun onTabNavStateChanged(tabId: String, canGoBack: Boolean, canGoForward: Boolean)
    fun onAdBlocked(tabId: String)
    fun onOpenNewTab(url: String)
    fun onShowFileChooser(
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams
    ): Boolean
    fun onEnterFullscreen(view: View, callback: WebChromeClient.CustomViewCallback)
    fun onExitFullscreen()
    fun onDownloadRequested(url: String, userAgent: String, contentDisposition: String, mimeType: String)
}

/**
 * Memory-smart multi-tab Chromium WebView pool.
 * Keeps at most MAX_LIVE_WEBVIEWS attached in RAM; background & synced tabs remain hibernated (0 MB)
 * until actually tapped by the user.
 */
class WebViewPool(
    private val context: Context,
    private val callbacks: WebViewCallbacks
) {
    companion object {
        private const val MAX_LIVE_WEBVIEWS = 6
        private const val DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    }

    private val pool = LinkedHashMap<String, WebView>(8, 0.75f, true)
    private val mobileDefaultUa: String by lazy { WebSettings.getDefaultUserAgent(context) }

    @Volatile
    var adBlockEnabled: Boolean = true

    fun getOrCreate(tabId: String, initialUrl: String, desktopMode: Boolean = false): WebView {
        pool[tabId]?.let { existing ->
            applyUserAgent(existing, desktopMode)
            return existing
        }

        // Evict oldest background WebView if pool exceeds memory budget
        if (pool.size >= MAX_LIVE_WEBVIEWS) {
            val oldestKey = pool.keys.firstOrNull { it != tabId }
            if (oldestKey != null) {
                destroyTab(oldestKey)
            }
        }

        val wv = createConfiguredWebView(tabId, desktopMode)
        pool[tabId] = wv
        if (initialUrl.isNotBlank() && !initialUrl.startsWith("lucent://")) {
            wv.loadUrl(initialUrl)
        }
        return wv
    }

    fun getIfAlive(tabId: String): WebView? = pool[tabId]

    fun setDesktopMode(tabId: String, desktop: Boolean) {
        pool[tabId]?.let { wv ->
            applyUserAgent(wv, desktop)
            wv.reload()
        }
    }

    fun destroyTab(tabId: String) {
        val wv = pool.remove(tabId) ?: return
        runCatching {
            (wv.parent as? ViewGroup)?.removeView(wv)
            wv.stopLoading()
            wv.onPause()
            wv.destroy()
        }
    }

    fun destroyAll() {
        val ids = pool.keys.toList()
        ids.forEach { destroyTab(it) }
    }

    private fun applyUserAgent(wv: WebView, desktop: Boolean) {
        val targetUa = if (desktop) DESKTOP_UA else mobileDefaultUa
        if (wv.settings.userAgentString != targetUa) {
            wv.settings.userAgentString = targetUa
            wv.settings.useWideViewPort = true
            wv.settings.loadWithOverviewMode = true
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfiguredWebView(tabId: String, desktopMode: Boolean): WebView {
        val wv = WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(wv, true)
        }

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportZoom(true)
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(true)
            allowFileAccess = true
            allowContentAccess = true
        }
        applyUserAgent(wv, desktopMode)

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                if (!adBlockEnabled || request == null || request.isForMainFrame) {
                    return super.shouldInterceptRequest(view, request)
                }
                val reqUrl = request.url?.toString()
                val pageHost = runCatching { Uri.parse(view?.url ?: "").host }.getOrNull()
                if (AdBlocker.shouldBlock(reqUrl, pageHost)) {
                    callbacks.onAdBlocked(tabId)
                    return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    return false
                }
                // Let external app schemes fail gracefully without breaking WebView
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!url.isNullOrBlank()) callbacks.onTabUrlChanged(tabId, url)
                callbacks.onTabLoadingChanged(tabId, true, 15)
                callbacks.onTabNavStateChanged(tabId, view?.canGoBack() == true, view?.canGoForward() == true)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!url.isNullOrBlank()) callbacks.onTabUrlChanged(tabId, url)
                callbacks.onTabLoadingChanged(tabId, false, 100)
                callbacks.onTabNavStateChanged(tabId, view?.canGoBack() == true, view?.canGoForward() == true)
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                callbacks.onTabLoadingChanged(tabId, newProgress < 100, newProgress)
            }

            override fun onReceivedTitle(view: WebView?, title: String?) {
                if (!title.isNullOrBlank()) {
                    callbacks.onTabTitleChanged(tabId, title)
                }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: android.os.Message?
            ): Boolean {
                val hit = view?.hitTestResult
                val extra = hit?.extra
                if (!extra.isNullOrBlank() && (extra.startsWith("http://") || extra.startsWith("https://"))) {
                    callbacks.onOpenNewTab(extra)
                    return true
                }
                return false
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                if (filePathCallback == null || fileChooserParams == null) return false
                return callbacks.onShowFileChooser(filePathCallback, fileChooserParams)
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view != null && callback != null) {
                    callbacks.onEnterFullscreen(view, callback)
                }
            }

            override fun onHideCustomView() {
                callbacks.onExitFullscreen()
            }
        }

        wv.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            callbacks.onDownloadRequested(url, userAgent, contentDisposition, mimeType)
        }

        return wv
    }

    fun enqueueSystemDownload(
        url: String,
        userAgent: String,
        contentDisposition: String,
        mimeType: String
    ): Boolean {
        return runCatching {
            val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType(mimeType)
                addRequestHeader("User-Agent", userAgent)
                val cookies = CookieManager.getInstance().getCookie(url)
                if (!cookies.isNullOrBlank()) addRequestHeader("Cookie", cookies)
                setTitle(filename)
                setDescription("Lucent Browser 正在下载...")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
            }
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            true
        }.getOrDefault(false)
    }
}
