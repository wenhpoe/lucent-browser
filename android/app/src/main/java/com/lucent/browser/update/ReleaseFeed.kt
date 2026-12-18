package com.lucent.browser.update

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Deliberately shares no account credentials, cookie jar or browsing state with sync and WebView. */
internal object UpdateHttp {
    private val hosts = setOf(
        "github.com", "api.github.com", "release-assets.githubusercontent.com",
        "objects.githubusercontent.com", "github-releases.githubusercontent.com"
    )

    fun allowed(url: HttpUrl) = url.isHttps && url.port == 443 && url.host in hosts &&
        url.username.isEmpty() && url.password.isEmpty()

    val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(9, TimeUnit.MINUTES)
        .followSslRedirects(false)
        .addNetworkInterceptor { chain ->
            if (!allowed(chain.request().url)) throw IOException("Unexpected update destination")
            val response = chain.proceed(chain.request())
            if (response.isRedirect) {
                val next = response.header("Location")?.let { response.request.url.resolve(it) }
                if (next == null || !allowed(next)) {
                    response.close()
                    throw IOException("Untrusted update redirect")
                }
            }
            response
        }.build()
}

internal class ReleaseFeed(private val client: OkHttpClient = UpdateHttp.client) {
    suspend fun check(installedCode: Int): ReleaseResult = withContext(Dispatchers.IO) {
        try {
            read("https://github.com/$UPDATE_REPOSITORY/releases/latest/download/latest.json", installedCode)
        } catch (invalid: InvalidRelease) {
            throw invalid
        } catch (unavailable: IOException) {
            currentCoroutineContext().ensureActive()
            // Includes old latest.json files without a checksum and the short window before CI uploads it.
            try {
                read("https://api.github.com/repos/$UPDATE_REPOSITORY/releases/latest", installedCode)
            } catch (failure: IOException) {
                failure.addSuppressed(unavailable)
                throw failure
            }
        }
    }

    private fun read(url: String, installedCode: Int): ReleaseResult {
        val request = Request.Builder().url(url)
            .header("User-Agent", "Lucent-Android/$installedCode")
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache").build()
        val call = client.newCall(request)
        call.timeout().timeout(20, TimeUnit.SECONDS)
        call.execute().use { response ->
            if (!response.isSuccessful) throw IOException("Release HTTP ${response.code}")
            val body = response.body ?: throw IOException("Missing release")
            val source = body.source()
            if (source.request(1_048_577L)) throw InvalidRelease("Release manifest exceeds 1 MiB")
            return ReleaseManifest.parse(source.readUtf8(), installedCode)
        }
    }
}
