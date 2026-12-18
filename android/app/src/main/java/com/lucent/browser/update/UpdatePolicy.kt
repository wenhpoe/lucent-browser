package com.lucent.browser.update

import java.util.concurrent.TimeUnit

/** Store just the user's selected release. Recompute and validate its URL and code when restoring. */
internal data class PendingRelease(
    val tag: String = "",
    val bytes: Long = 0,
    val digest: String = "",
    val notes: String = ""
) {
    fun release() = AndroidRelease(tag.orEmpty(), bytes, digest.orEmpty(), notes.orEmpty())
}

/** All times are epoch milliseconds. Manual checks are independent of the automatic reminder policy. */
internal data class UpdatePolicy(
    val enabled: Boolean = true,
    val lastAttempt: Long = 0L,
    val skippedCode: Int = 0,
    val deferredCode: Int = 0,
    val deferredAt: Long = 0L,
    val pending: PendingRelease? = null
) {
    fun due(now: Long, debug: Boolean): Boolean = !debug && enabled && elapsed(lastAttempt, now)

    fun shouldRemind(code: Int, now: Long): Boolean = enabled && code > skippedCode &&
        (code != deferredCode || elapsed(deferredAt, now))

    fun skip(code: Int) = copy(skippedCode = maxOf(code, skippedCode))
    fun later(code: Int, now: Long) = copy(deferredCode = code, deferredAt = now)

    private fun elapsed(since: Long, now: Long): Boolean = since <= 0L || now < since ||
        now - since >= TimeUnit.DAYS.toMillis(1)
}
