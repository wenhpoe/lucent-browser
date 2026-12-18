package com.lucent.browser

import com.lucent.browser.data.ResumableDownload
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

class ResumableDownloadTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun pauseDoesNotFetchAndResumeUsesConfirmedRange() = runBlocking {
        MockWebServer().use { server ->
            val url = server.url("/part").toString()
            val dir = temp.newFolder()
            val transfer = ResumableDownload(dir)
            val paused = File(dir, "paused")
            paused.createNewFile()
            assertFalse(transfer.fetch(url, ""))
            assertEquals(0, server.requestCount)
            val partial = File(dir, "content")
            partial.writeText("abc")
            File(dir, "validator").writeText("v1")
            paused.delete()
            server.enqueue(MockResponse().setResponseCode(206).setHeader("Content-Range", "bytes 3-5/6")
                .setHeader("ETag", "v1").setBody("def"))
            assertTrue(transfer.fetch(url, ""))
            val sent = requireNotNull(server.takeRequest(1, TimeUnit.SECONDS))
            assertEquals("bytes=3-", sent.getHeader("Range"))
            assertEquals("v1", sent.getHeader("If-Range"))
            assertEquals("abcdef", partial.readText())
        }
    }

    @Test fun changedEntityCannotMixOldAndNewBytes() = runBlocking {
        MockWebServer().use { server ->
            val url = server.url("/replace").toString()
            val dir = temp.newFolder()
            val transfer = ResumableDownload(dir)
            val file = File(dir, "content")
            file.writeText("abc")
            File(dir, "validator").writeText("v1")
            server.enqueue(MockResponse().setResponseCode(206).setHeader("Content-Range", "bytes 3-5/6")
                .setHeader("ETag", "v2").setBody("new"))
            assertTrue(runCatching { transfer.fetch(url, "") }.exceptionOrNull() is IOException)
            assertEquals("abc", file.readText())
            server.enqueue(MockResponse().setHeader("ETag", "v2").setBody("fresh!"))
            assertTrue(transfer.fetch(url, ""))
            assertEquals("fresh!", file.readText())
        }
    }
}
