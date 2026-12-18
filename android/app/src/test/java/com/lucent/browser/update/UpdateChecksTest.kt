package com.lucent.browser.update

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class UpdateChecksTest {
    @get:Rule val storage = TemporaryFolder()
    private val day = TimeUnit.DAYS.toMillis(1)
    private val count = AtomicInteger()
    private var now = 100 * day
    private var newVersion = AndroidRelease("v1.7.1", 23, "a".repeat(64), "Notes")

    private fun checks(debug: Boolean = false, fetch: suspend (Int) -> ReleaseResult = {
        count.incrementAndGet()
        ReleaseResult.Newer(newVersion)
    }) = UpdateChecks(storage.root, 10700, debug, fetch) { now }

    @Test fun concurrentStartsReserveOneAttemptAndRestartKeepsTheInterval() = runBlocking {
        val oneApp = checks()
        val results = List(6) { async { oneApp.automatic() } }.awaitAll()
        assertEquals(listOf(newVersion), results.filterNotNull())
        assertEquals(1, count.get())
        now += day - 1
        assertNull(checks().automatic())
        now++
        assertEquals(newVersion, checks().automatic())
        assertEquals(2, count.get())
    }

    @Test fun skipAndDeferSurviveRestartButNeverSuppressManualRequests() = runBlocking {
        checks().later(newVersion)
        now += day - 1
        assertNull(checks().automatic())
        assertEquals(ReleaseResult.Newer(newVersion), checks().manual())
        now += day
        assertEquals(newVersion, checks().automatic())
        checks().skip(newVersion)
        now += day
        assertNull(checks().automatic())
        assertEquals(ReleaseResult.Newer(newVersion), checks().manual())
        newVersion = newVersion.copy(tag = "v1.7.2")
        now += day
        assertEquals(newVersion, checks().automatic())
    }

    @Test fun disableWhileCheckingSuppressesPendingPromptAndFutureStarts() = runBlocking {
        val inProgress = CompletableDeferred<Unit>()
        val finish = CompletableDeferred<Unit>()
        val engine = checks {
            inProgress.complete(Unit)
            finish.await()
            ReleaseResult.Newer(newVersion)
        }
        val pending = async { engine.automatic() }
        inProgress.await()
        engine.enable(false)
        finish.complete(Unit)
        assertNull(pending.await())
        now += day
        assertFalse(checks().enabled())
        assertNull(checks().automatic())
        assertEquals(ReleaseResult.Newer(newVersion), checks().manual())
    }

    @Test fun offlineAutomaticAttemptDoesNotLoopAndDebugOnlyChecksManually() = runBlocking {
        val offline = checks { throw IOException("offline") }
        assertTrue(runCatching { offline.automatic() }.exceptionOrNull() is IOException)
        assertNull(checks().automatic())
        now += day
        val debug = checks(debug = true)
        assertFalse(debug.enabled())
        assertNull(debug.automatic())
        assertEquals(0, count.get())
        assertEquals(ReleaseResult.Newer(newVersion), debug.manual())
    }
}
