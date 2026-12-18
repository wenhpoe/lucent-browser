package com.lucent.browser.update

import com.google.gson.JsonParser
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.TimeUnit

class ReleaseFeedTest {
    private val release = AndroidRelease("v1.10.0", 18_600_000, "a".repeat(64), "New release")
    private val json = """{
        "tag_name":"v1.10.0", "body":"New release", "assets":[
          {"name":"mac.dmg"},
          {"name":"Lucent-Browser-1.10.0-android.apk","size":18600000,
           "browser_download_url":"${release.url}","sha256":"${release.sha256}"}
        ]
    }""".trimIndent()

    @Test fun stableVersionsUseGradleNumberingAndIgnoreAlreadyInstalledBuilds() {
        assertEquals(11000, release.code)
        assertEquals(ReleaseResult.Newer(release), ReleaseManifest.parse(json, 10999))
        assertEquals(ReleaseResult.Current("1.10.0"), ReleaseManifest.parse(json, 11000))
        assertEquals(ReleaseResult.Current("1.10.0"), ReleaseManifest.parse(json, 20000))
        val old = """{"tag_name":"v1.7.0", "assets":[]}"""
        assertEquals(ReleaseResult.Current("1.7.0"), ReleaseManifest.parse(old, 10700))
        for (tag in listOf("", "v1.0", "1.2.0-beta", "v1.0.02", "2.1.100", "v1.100.2", "v0.0.0", "999999.1.1")) {
            assertThrows(InvalidRelease::class.java) { stableCode(tag) }
        }
    }

    @Test fun malformedDataMustNeverOfferAnUpgrade() {
        val duplicate = JsonParser.parseString(json).asJsonObject
        val assets = duplicate.getAsJsonArray("assets")
        assets.add(assets[1].deepCopy())
        val invalid = listOf(
            "{}", "[]", "null", "{broken", duplicate.toString(),
            json.replaceFirst("{", "{\"prerelease\":true,"),
            json.replaceFirst("{", "{\"draft\":true,"),
            json.replace(release.url, "https://example.org/file.apk"),
            json.replace("github.com", "github.com.example.org"),
            json.replace("18600000", "0"), json.replace("18600000", "-1"),
            json.replace("18600000", "1.5"), json.replace(release.sha256, "1234"),
            json.replace("android.apk", "windows.exe"), json.replace("v1.10.0", "v1.10.0-rc.1")
        )
        invalid.forEach { input -> assertThrows(InvalidRelease::class.java) { ReleaseManifest.parse(input, 10700) } }
    }

    @Test fun onlyOfficialHttpsDestinationsArePermitted() {
        assertTrue(UpdateHttp.allowed(release.url.toHttpUrl()))
        assertTrue(UpdateHttp.allowed("https://release-assets.githubusercontent.com/a".toHttpUrl()))
        for (url in listOf("http://github.com/", "https://github.com:8443/", "https://example.com/",
                "https://github.com.example.com/", "https://example@github.com/")) {
            assertFalse(UpdateHttp.allowed(url.toHttpUrl()))
        }
    }

    @Test fun oldManifestFallsBackToGitHubAssetDigestWithoutSendingAccountData() = runBlocking {
        MockWebServer().use { server ->
            val legacy = json.replace(",\"sha256\":\"${release.sha256}\"", "")
            server.enqueue(MockResponse().setBody(legacy))
            val api = json.replace("\"sha256\":\"", "\"digest\":\"sha256:")
            server.enqueue(MockResponse().setBody(api))
            assertEquals(ReleaseResult.Newer(release), ReleaseFeed(testClient(server)).check(10700))
            val manifest = requireNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            val fallback = requireNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("/$UPDATE_REPOSITORY/releases/latest/download/latest.json", manifest.path)
            assertEquals("/repos/$UPDATE_REPOSITORY/releases/latest", fallback.path)
            listOf(manifest, fallback).forEach { req ->
                assertNull(req.getHeader("Authorization"))
                assertNull(req.getHeader("Cookie"))
            }
        }
    }

    @Test fun oversizedResponseIsNotParsedOrRetriedAsAnApiFailure() = runBlocking {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setChunkedBody("a".repeat(1_048_577), 4096))
            val failure = runCatching { ReleaseFeed(testClient(server)).check(10700) }.exceptionOrNull()
            assertTrue(failure is InvalidRelease)
            assertEquals(1, server.requestCount)
        }
    }
}

internal fun testClient(server: MockWebServer): OkHttpClient {
    val base = server.url("/")
    return OkHttpClient.Builder().callTimeout(5, TimeUnit.SECONDS).readTimeout(3, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val req = chain.request()
            val target = requireNotNull(base.resolve(req.url.encodedPath))
            chain.proceed(req.newBuilder().url(target).build())
        }.build()
}
