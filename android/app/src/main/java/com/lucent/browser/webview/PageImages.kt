package com.lucent.browser.webview

import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.LruCache
import android.webkit.WebView
import com.lucent.browser.data.webHost

/** Only keep a small number of downsampled frames in memory. Never write page images to disk. */
class PageImages {
    private val frames = LruCache<String, Bitmap>(16)
    private val icons = LruCache<String, Bitmap>(60)

    fun preview(id: String): Bitmap? = frames[id]
    fun icon(url: String): Bitmap? = icons[webHost(url)]
    fun rememberIcon(url: String, bitmap: Bitmap) {
        if (bitmap.width <= 256 && bitmap.height <= 256) icons.put(webHost(url), bitmap)
    }

    fun capture(id: String, view: WebView) {
        if (!view.isAttachedToWindow || view.width == 0 || view.height == 0) return
        val bitmap = Bitmap.createBitmap(352, 192, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val scale = bitmap.width.toFloat() / view.width
        canvas.scale(scale, scale)
        canvas.translate(-view.scrollX.toFloat(), -view.scrollY.toFloat())
        try {
            view.draw(canvas)
            frames.put(id, bitmap)
        } catch (error: RuntimeException) {
            // Some pages use hardware-only images that cannot be copied into a software canvas.
            frames.remove(id)
        }
    }

    fun forget(id: String) { frames.remove(id) }
    fun clear() {
        frames.evictAll()
        icons.evictAll()
    }
}
