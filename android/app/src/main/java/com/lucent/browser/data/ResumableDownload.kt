package com.lucent.browser.data

import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

internal class UnexpectedDownloadSize : IOException("Response does not match the published size")

/** One worker owns each directory. Only append when the server confirms the offset and entity. */
internal class ResumableDownload(
    private val files: File,
    private val client: OkHttpClient = defaultClient,
    private val expectedBytes: Long? = null
) {
    private val partial = File(files, "content")
    private val validator = File(files, "validator")
    private val paused = File(files, "paused")

    suspend fun fetch(url: String, userAgent: String): Boolean {
        if (paused.exists()) return false
        val offset = partial.length()
        if (expectedBytes != null && offset > expectedBytes) throw UnexpectedDownloadSize()
        val tag = validator.takeIf { it.exists() }?.readText()
        val request = Request.Builder().url(url).header("Accept-Encoding", "identity")
        if (userAgent.isNotEmpty()) request.header("User-Agent", userAgent)
        val resume = offset > 0 && !tag.isNullOrBlank()
        if (resume) {
            request.header("Range", "bytes=$offset-").header("If-Range", requireNotNull(tag))
        }
        client.newCall(request.build()).execute().use { response ->
            if (response.code == 416) {
                validator.writeText("")
                throw IOException("Range no longer available")
            }
            if (response.code !in listOf(200, 206)) throw IOException("HTTP " + response.code)
            val append = response.code == 206
            val entity = response.header("ETag")?.takeUnless { it.startsWith("W/") } ?: response.header("Last-Modified")
            val range = response.header("Content-Range")
            if (append && (!resume || range?.startsWith("bytes $offset-") != true || (entity != null && entity != tag))) {
                validator.writeText("")
                throw IOException("Unexpected byte range")
            }
            val body = response.body ?: throw IOException("Empty response")
            val total = if (append) range?.substringAfter('/')?.toLongOrNull() ?: throw IOException("Unknown file size")
                else body.contentLength()
            if (expectedBytes != null && total >= 0 && expectedBytes != total) throw UnexpectedDownloadSize()
            File(files, "size").writeText(total.toString())
            FileOutputStream(partial, append).use { output ->
                validator.writeText(entity ?: if (append) tag.orEmpty() else "")
                val input = body.byteStream()
                val buffer = ByteArray(65536)
                var received = if (append) offset else 0L
                while (true) {
                    currentCoroutineContext().ensureActive()
                    if (paused.exists()) return false
                    val read = input.read(buffer)
                    if (read < 0) break
                    received += read
                    if (expectedBytes != null && received > expectedBytes) throw UnexpectedDownloadSize()
                    output.write(buffer, 0, read)
                }
            }
            val target = expectedBytes ?: total
            if (target >= 0 && partial.length() != target) throw IOException("Incomplete download")
            return true
        }
    }

    private companion object {
        val defaultClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS).callTimeout(9, TimeUnit.MINUTES).build()
    }
}
