package com.lucent.browser.update

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

class UpdatePackageTest {
    @get:Rule val storage = TemporaryFolder()
    private val hash = MessageDigest.getInstance("SHA-256").digest("abcdef".toByteArray()).hex()
    private val release = AndroidRelease("v1.7.1", 6, hash, "Notes")
    private val installed = ApkIdentity("com.lucent.browser", 10700, "1.7.0", setOf("signer-A"))
    private val matching = installed.copy(versionCode = 10701, versionName = "1.7.1")

    @Test fun onlyNewerMatchingPackagesSignedByTheSameKeysCanPass() {
        matching.requireUpgradeFrom(installed, release)
        for (bad in listOf(
            installed, matching.copy(versionCode = 10702), matching.copy(versionName = "1.7.2"),
            matching.copy(packageName = "com.lucent.browser.debug"), matching.copy(signers = emptySet()),
            matching.copy(signers = setOf("signer-B")), matching.copy(signers = setOf("signer-A", "signer-B"))
        )) {
            assertThrows(RejectedApk::class.java) { bad.requireUpgradeFrom(installed, release) }
        }
        val debug = installed.copy(packageName = "com.lucent.browser.debug")
        assertThrows(RejectedApk::class.java) { matching.copy(packageName = debug.packageName).requireUpgradeFrom(debug, release) }
        assertThrows(RejectedApk::class.java) { matching.requireUpgradeFrom(matching, release) }
    }

    @Test fun confirmedRangeResumesAfterRestartAndInstallationRechecksBytes() = runBlocking {
        MockWebServer().use { server ->
            val client = testClient(server)
            var inspected = 0
            fun task() = UpdatePackage(storage.root, release, { apk, target ->
                assertEquals("abcdef", apk.readText())
                matching.requireUpgradeFrom(installed, target)
                inspected++
            }, client)
            val start = task()
            start.pause()
            assertNull(start.fetch())
            assertEquals(0, server.requestCount)
            val directory = File(storage.root, hash)
            File(directory, "content").writeText("abc")
            File(directory, "validator").writeText("build-1")
            val resumed = task()
            assertTrue(resumed.isPaused)
            assertEquals(3L, resumed.received)
            resumed.resume()
            server.enqueue(MockResponse().setResponseCode(206).setHeader("ETag", "build-1")
                .setHeader("Content-Range", "bytes 3-5/6").setBody("def"))
            val apk = requireNotNull(resumed.fetch())
            val request = requireNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("bytes=3-", request.getHeader("Range"))
            assertEquals("build-1", request.getHeader("If-Range"))
            assertEquals(apk, task().verifiedFile())
            assertEquals(2, inspected)
            apk.writeText("abcdef".reversed())
            assertTrue(runCatching { task().verifiedFile() }.exceptionOrNull() is RejectedApk)
            assertFalse(apk.exists())
            assertEquals(2, inspected)
        }
    }

    @Test fun invalidSizesBytesAndSignaturesCannotLeaveAnInstallableApk() = runBlocking {
        MockWebServer().use { server ->
            val task = UpdatePackage(storage.root, release, { _, _ -> throw RejectedApk("Wrong signer") }, testClient(server))
            val unsafe = listOf(
                MockResponse().setBody("abc"), MockResponse().setChunkedBody("abcdefX", 2),
                MockResponse().setBody("wrong!"), MockResponse().setBody("abcdef")
            )
            for (response in unsafe) {
                server.enqueue(response)
                val error = runCatching { task.fetch() }.exceptionOrNull()
                assertTrue(error is RejectedApk)
                assertEquals(0L, task.received)
                assertFalse(File(storage.root, hash).walk().any { it.extension == "apk" })
            }
        }
    }

    @Test fun interruptedTransferKeepsBytesAndCanBeRetried() = runBlocking {
        MockWebServer().use { server ->
            val task = UpdatePackage(storage.root, release, { _, _ -> }, testClient(server))
            server.enqueue(MockResponse().setHeader("ETag", "v1").setChunkedBody("abc", 1))
            val failure = runCatching { task.fetch() }.exceptionOrNull()
            assertTrue(failure is IOException && failure !is RejectedApk)
            assertEquals(3L, task.received)
            server.enqueue(MockResponse().setBody("abcdef"))
            assertEquals("abcdef", task.fetch()?.readText())
        }
    }
}
