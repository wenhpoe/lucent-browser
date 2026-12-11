package com.lucent.browser.data

import android.net.Uri

/**
 * Lightweight O(1) host-suffix ad & tracker blocker for Android Chromium WebView.
 */
object AdBlocker {
    private val blockedDomains = setOf(
        "doubleclick.net",
        "googlesyndication.com",
        "googleadservices.com",
        "adservice.google.com",
        "pagead2.googlesyndication.com",
        "google-analytics.com",
        "googletagmanager.com",
        "adnxs.com",
        "adsrvr.org",
        "amazon-adsystem.com",
        "taboola.com",
        "outbrain.com",
        "criteo.com",
        "criteo.net",
        "pubmatic.com",
        "rubiconproject.com",
        "openx.net",
        "scorecardresearch.com",
        "quantserve.com",
        "hotjar.com",
        "mixpanel.com",
        "segment.io",
        "pos.baidu.com",
        "cpro.baidu.com",
        "hm.baidu.com",
        "eclick.baidu.com",
        "dup.baidustatic.com",
        "tanx.com",
        "alimama.cn",
        "cnzz.com",
        "umeng.com",
        "51.la",
        "ads.twitter.com",
        "analytics.tiktok.com",
        "connect.facebook.net",
        "pixel.facebook.com"
    )

    fun shouldBlock(url: String?, pageHost: String? = null): Boolean {
        if (url.isNullOrBlank()) return false
        val host = runCatching { Uri.parse(url).host?.lowercase() }.getOrNull() ?: return false
        if (host.isBlank()) return false
        // Never block same-host first-party navigation/assets
        if (!pageHost.isNullOrBlank() && host == pageHost.lowercase()) return false

        var candidate = host
        while (candidate.contains('.')) {
            if (blockedDomains.contains(candidate)) return true
            candidate = candidate.substringAfter('.')
        }
        return false
    }
}
