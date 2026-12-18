package com.lucent.browser.update

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicInteger

class UpdateSessionTest {
    @get:Rule val temp = TemporaryFolder()
    private val release = AndroidRelease("v1.7.1", 1000L, "7".repeat(64), "# 本次更新\n- 说明一\n* **说明二**")
    private val checks get() = UpdateChecks(temp.root, 10700, false, { ReleaseResult.Newer(release) })

    private inner class Transfer : UpdateTransfer {
        val changes = MutableStateFlow(Offer(release, Step.DOWNLOADING, 300))
        var count = 0
        var invalid = false
        override suspend fun start() {
            count++
            changes.value = changes.value.copy(step = Step.DOWNLOADING)
        }
        override suspend fun pause() { changes.value = changes.value.copy(step = Step.PAUSED) }
        override fun observe() = changes
        override suspend fun verified(): File {
            if (invalid) throw RejectedApk("changed on disk")
            return File(temp.root, "candidate.apk")
        }
    }

    private fun scenario(run: suspend CoroutineScope.() -> Unit) = runBlocking {
        withTimeout(6000) {
            val scope = CoroutineScope(coroutineContext + Job(coroutineContext[Job]))
            try {
                scope.run()
            } finally {
                scope.cancel()
            }
        }
    }

    private suspend fun UpdateSession.await(step: Step) = status.first { it is Offer && it.step == step } as Offer

    @Test fun debugManualCheckShowsThePublishedVersionWithoutDownloadOrAutomaticRequests() = scenario {
        val calls = AtomicInteger()
        val gate = CompletableDeferred<Unit>()
        val source = UpdateChecks(temp.root, 10700, true, {
            calls.incrementAndGet()
            gate.await()
            ReleaseResult.Newer(release)
        })
        val session = UpdateSession(this, source, { error("No downloads in debug") }, {}, debug = true)
        assertFalse(session.automatic.value)
        assertEquals(0, calls.get())
        session.manual()
        session.manual()
        assertEquals(UpdateStatus.Checking, session.status.value)
        gate.complete(Unit)
        assertEquals(UpdateStatus.Published("1.7.1"), session.status.first { it is UpdateStatus.Published })
        session.download()
        assertNull(session.verifyForInstall())
        assertEquals(1, calls.get())
    }

    @Test fun automaticPromptAndOneDownloadSurvivePauseRestartAndInvalidatedFile() = scenario {
        val task = Transfer()
        val session = UpdateSession(this, checks, { task }, {}, debug = false)
        assertEquals(release, session.prompts.first())
        assertEquals(0, task.count)
        session.download()
        session.download()
        assertEquals(300L, session.await(Step.DOWNLOADING).received)
        session.pause()
        session.await(Step.PAUSED)
        assertEquals(1, task.count)
        assertEquals(release, checks.pendingDownload())
        val restored = UpdateSession(this, checks, { task }, {}, debug = false)
        assertEquals(300L, restored.await(Step.PAUSED).received)
        restored.download()
        restored.await(Step.DOWNLOADING)
        assertEquals(2, task.count)
        task.changes.value = Offer(release, Step.VERIFYING)
        restored.await(Step.VERIFYING)
        assertNull(restored.verifyForInstall())
        task.changes.value = Offer(release, Step.READY)
        restored.await(Step.READY)
        assertEquals("candidate.apk", restored.verifyForInstall()?.name)
        task.invalid = true
        assertNull(restored.verifyForInstall())
        assertEquals(0L, restored.await(Step.REJECTED).received)
    }

    @Test fun aCompletedUpgradeClearsOnlyItsDownloadAndNeverRestoresADowngrade() = scenario {
        checks.enable(false)
        checks.rememberDownload(release)
        val upgraded = UpdateChecks(temp.root, 10701, false)
        assertNull(upgraded.pendingDownload())
        assertFalse(upgraded.enabled())
        assertNull(checks.pendingDownload())
    }

    @Test fun manualRetryCanFindTheLatestVersionAfterAnOfflineStartup() = scenario {
        val count = AtomicInteger()
        val source = UpdateChecks(temp.root, 10700, false, {
            if (count.incrementAndGet() == 1) throw IOException("offline")
            ReleaseResult.Current("1.7.0")
        })
        val session = UpdateSession(this, source, { error("No download") }, {}, debug = false)
        assertEquals(UpdateStatus.Unavailable(), session.status.first { it is UpdateStatus.Unavailable })
        session.manual()
        session.status.first { it is UpdateStatus.Current }
        assertEquals(2, count.get())
    }

    @Test fun skippingHidesOnlyAutomaticOffersAndManualChecksRemainAvailable() = scenario {
        val saved = CompletableDeferred<String>()
        val session = UpdateSession(this, checks, { error("No download") }, { saved.complete(it) }, debug = false)
        session.prompts.first()
        session.postpone(skip = true)
        assertTrue(saved.await().contains(release.version))
        assertEquals(UpdateStatus.Skipped("1.7.1"), session.status.value)
        session.manual()
        assertEquals(release, session.prompts.first())
        assertEquals(Step.OFFER, (session.status.value as Offer).step)
    }

    @Test fun notesAreReadableTextAndMissingContentHasAFallback() {
        assertEquals(listOf("本次更新", "说明一", "说明二"), releaseNotes(release.notes))
        assertEquals(listOf("此版本未提供更新说明。"), releaseNotes("  \n  **  "))
    }
}
