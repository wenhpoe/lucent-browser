package com.lucent.browser.update

import com.lucent.browser.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.IOException

/** Owned by the browser ViewModel. UI commands and state changes run on the main dispatcher. */
internal class UpdateSession(
    private val scope: CoroutineScope,
    private val checks: UpdateChecks,
    private val transfer: (AndroidRelease) -> UpdateTransfer,
    private val message: (String) -> Unit,
    val debug: Boolean = BuildConfig.DEBUG,
    val version: String = BuildConfig.VERSION_NAME
) {
    private val current = MutableStateFlow<UpdateStatus>(UpdateStatus.Idle)
    private val enabled = MutableStateFlow(!debug)
    private val reminders = Channel<AndroidRelease>(Channel.CONFLATED)
    private val commands = Mutex()
    private var observer: Job? = null
    private var startup: Job? = null
    private var preferenceChanged = false
    val status = current.asStateFlow()
    val automatic = enabled.asStateFlow()
    val prompts = reminders.receiveAsFlow()

    init {
        if (!debug) startup = scope.launch { restoreAndCheck() }
    }

    private suspend fun restoreAndCheck() {
        try {
            val saved = checks.enabled()
            if (!preferenceChanged) enabled.value = saved
            val pending = checks.pendingDownload()
            if (pending != null) {
                val restoring = Offer(pending, Step.WAITING)
                current.value = restoring
                watch(restoring)
            }
            val next = checks.automatic() ?: return
            val previous = current.value as? Offer
            if (!enabled.value || previous?.isActive == true) return
            if (previous != null && previous.release.code >= next.code) return
            offer(next)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (unavailable: IOException) {
            // An offline startup must not interrupt browsing. A manual check is always available.
            if (current.value == UpdateStatus.Idle) current.value = failureStatus(unavailable)
        }
    }

    fun enable(value: Boolean) {
        if (debug || enabled.value == value) return
        preferenceChanged = true
        enabled.value = value
        scope.launch {
            // Preserve tap order before dispatching preference writes to different IO threads.
            commands.withLock {
                try {
                    checks.enable(value)
                } catch (error: IOException) {
                    if (enabled.value == value) enabled.value = !value
                    message("无法保存自动检查设置")
                }
            }
        }
    }

    fun manual() {
        if (current.value == UpdateStatus.Checking || current.value is Offer) return
        startup?.cancel()
        current.value = UpdateStatus.Checking
        scope.launch {
            try {
                when (val result = checks.manual()) {
                    is ReleaseResult.Current -> current.value = if (debug) UpdateStatus.Published(result.latest)
                        else UpdateStatus.Current(System.currentTimeMillis())
                    is ReleaseResult.Newer -> if (debug) current.value = UpdateStatus.Published(result.release.version)
                        else offer(result.release)
                }
            } catch (error: IOException) {
                current.value = failureStatus(error)
            }
        }
    }

    private fun failureStatus(error: IOException) = UpdateStatus.Unavailable(
        invalid = error is InvalidRelease || error is DigestUnavailable
    )

    private fun offer(release: AndroidRelease) {
        observer?.cancel()
        current.value = Offer(release)
        reminders.trySend(release)
    }

    fun postpone(skip: Boolean = false) {
        val offer = current.value as? Offer ?: return
        if (offer.step != Step.OFFER) return
        val release = offer.release
        if (skip) current.value = UpdateStatus.Skipped(release.version)
        scope.launch {
            try {
                if (skip) checks.skip(release) else checks.later(release)
                message(if (skip) "已跳过 ${release.version}，可手动检查更新" else "24 小时内不再提醒")
            } catch (error: IOException) {
                if (current.value == UpdateStatus.Skipped(release.version)) current.value = offer
                message("无法保存提醒偏好，请重试")
            }
        }
    }

    fun download() = changeTransfer(pause = false)
    fun pause() = changeTransfer(pause = true)

    private fun changeTransfer(pause: Boolean) {
        val offer = current.value as? Offer ?: return
        if (debug || !offer.accepts(pause)) return
        startup?.cancel()
        scope.launch {
            commands.withLock {
                if (current.value != offer) return@withLock
                observer?.cancel()
                val next = offer.copy(step = if (pause) Step.PAUSED else Step.WAITING)
                current.value = next
                try {
                    val task = transfer(offer.release)
                    if (pause) task.pause() else {
                        checks.rememberDownload(offer.release)
                        task.start()
                    }
                    watch(next)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (failure: Exception) {
                    if (pause) watch(offer) else current.value = offer.copy(step = Step.FAILED)
                    message(if (pause) "无法暂停下载" else "无法启动下载，请稍后重试")
                }
            }
        }
    }

    private fun watch(initial: Offer) {
        observer?.cancel()
        observer = scope.launch {
            try {
                transfer(initial.release).observe().collect { current.value = it }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (invalid: RejectedApk) {
                current.value = initial.copy(step = Step.REJECTED, received = 0)
            } catch (failure: Exception) {
                current.value = initial.copy(step = Step.FAILED)
                message("读取更新进度失败，请重试")
            }
        }
    }

    /** Called by the sheet's coroutine so dismissing it also cancels a pending installation. */
    suspend fun verifyForInstall(): File? {
        val offer = current.value as? Offer ?: return null
        if (debug || offer.step != Step.READY) return null
        startup?.cancel()
        val verifying = offer.copy(step = Step.VERIFYING)
        current.value = verifying
        return try {
            transfer(offer.release).verified()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (invalid: RejectedApk) {
            current.value = offer.copy(step = Step.REJECTED, received = 0L)
            null
        } catch (error: Exception) {
            current.value = offer.copy(step = Step.FAILED, received = 0L)
            message("无法读取安装包，请重新下载")
            null
        } finally {
            current.compareAndSet(verifying, offer)
        }
    }
}

private val Offer.isActive get() = step == Step.DOWNLOADING || step == Step.WAITING || step == Step.VERIFYING

private fun Offer.accepts(pause: Boolean): Boolean = when (step) {
    Step.OFFER, Step.PAUSED, Step.REJECTED, Step.FAILED -> !pause
    Step.DOWNLOADING, Step.WAITING -> pause
    Step.VERIFYING, Step.READY -> false
}
