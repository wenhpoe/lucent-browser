package com.lucent.browser.update

import kotlinx.coroutines.flow.Flow
import java.io.File

internal sealed interface UpdateStatus {
    data object Idle : UpdateStatus
    data object Checking : UpdateStatus
    data class Current(val checkedAt: Long) : UpdateStatus
    data class Published(val version: String) : UpdateStatus
    data class Skipped(val version: String) : UpdateStatus
    data class Unavailable(val invalid: Boolean = false) : UpdateStatus
}

internal enum class Step { OFFER, WAITING, DOWNLOADING, PAUSED, FAILED, VERIFYING, READY, REJECTED }

internal data class Offer(
    val release: AndroidRelease,
    val step: Step = Step.OFFER,
    val received: Long = 0L
) : UpdateStatus {
    val hasProgress get() = step in listOf(Step.WAITING, Step.DOWNLOADING, Step.PAUSED, Step.FAILED)
    val fraction get() = (received.toFloat() / release.size).coerceIn(0f, 1f)
}

internal interface UpdateTransfer {
    suspend fun start()
    suspend fun pause()
    fun observe(): Flow<Offer>
    suspend fun verified(): File
}

/** Release notes come from GitHub as plain text / Markdown. Never render remote markup in the sheet. */
internal fun releaseNotes(body: String): List<String> = body.lineSequence()
    .map { it.trim().trimStart('#').trim().removePrefix("- ").removePrefix("* ").removePrefix("• ").trim() }
    .filter { it.isNotBlank() }
    .map { it.replace("**", "").trim() }
    .filter { it.isNotBlank() }
    .toList()
    .ifEmpty { listOf("此版本未提供更新说明。") }
