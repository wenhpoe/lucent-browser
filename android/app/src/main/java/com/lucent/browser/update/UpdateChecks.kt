package com.lucent.browser.update

import android.content.Context
import com.google.gson.Gson
import com.google.gson.JsonParseException
import com.lucent.browser.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

/** One instance per app. A startup reserves its time slot before the request, even if offline. */
internal class UpdateChecks(
    directory: File,
    private val installedCode: Int,
    private val debug: Boolean,
    private val request: suspend (Int) -> ReleaseResult = ReleaseFeed()::check,
    private val clock: () -> Long = System::currentTimeMillis
) {
    constructor(context: Context) : this(context.noBackupFilesDir, BuildConfig.VERSION_CODE, BuildConfig.DEBUG)

    private val file = File(directory, "app-updates.json")
    private val gson = Gson()
    private val guard = Mutex()

    suspend fun enabled() = !debug && locked { read().enabled }
    suspend fun enable(value: Boolean) = locked { save(read().copy(enabled = value)) }
    suspend fun skip(release: AndroidRelease) = locked { save(read().skip(release.code)) }
    suspend fun later(release: AndroidRelease) = locked { save(read().later(release.code, clock())) }

    suspend fun rememberDownload(release: AndroidRelease) = locked {
        require(!debug && release.code > installedCode)
        val record = PendingRelease(release.tag, release.size, release.sha256, release.notes)
        save(read().copy(pending = record))
    }

    suspend fun pendingDownload(): AndroidRelease? = locked {
        if (debug) return@locked null
        val policy = read()
        val record = policy.pending ?: return@locked null
        val release = try {
            record.release()
        } catch (invalid: InvalidRelease) {
            save(policy.copy(pending = null))
            throw invalid
        }
        if (release.code > installedCode) return@locked release
        save(policy.copy(pending = null))
        null
    }

    suspend fun automatic(): AndroidRelease? {
        if (debug) return null
        val reserved = locked {
            val current = read()
            val now = clock()
            if (!current.due(now, debug)) return@locked false
            save(current.copy(lastAttempt = now))
            true
        }
        if (!reserved) return null
        val latest = request(installedCode) as? ReleaseResult.Newer ?: return null
        // The user may have disabled reminders or deferred this version during the request.
        return locked { latest.release.takeIf { read().shouldRemind(it.code, clock()) } }
    }

    suspend fun manual(): ReleaseResult = request(installedCode)

    private suspend fun <T> locked(block: () -> T): T = withContext(Dispatchers.IO) {
        guard.withLock { block() }
    }

    private fun read(): UpdatePolicy {
        if (!file.exists()) return UpdatePolicy()
        return try {
            file.bufferedReader().use { gson.fromJson(it, UpdatePolicy::class.java) }
                ?: throw IOException("Missing update preferences")
        } catch (error: JsonParseException) {
            throw IOException("Invalid update preferences", error)
        }
    }

    private fun save(policy: UpdatePolicy) {
        val next = File(file.path + ".new")
        try {
            next.outputStream().use {
                it.write(gson.toJson(policy).toByteArray())
                it.fd.sync()
            }
            Files.move(next.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        } finally {
            Files.deleteIfExists(next.toPath())
        }
    }
}
