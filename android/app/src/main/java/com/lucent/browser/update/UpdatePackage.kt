package com.lucent.browser.update

import com.lucent.browser.data.ResumableDownload
import com.lucent.browser.data.UnexpectedDownloadSize
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import okhttp3.OkHttpClient
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.security.MessageDigest

/** Run on an IO dispatcher with one download owner. No APK is published to shared storage. */
internal class UpdatePackage(
    root: File,
    private val release: AndroidRelease,
    private val inspect: (File, AndroidRelease) -> Unit,
    client: OkHttpClient = UpdateHttp.client
) {
    private val directory = File(root, release.sha256)
    private val part = File(directory, "content")
    private val candidate = File(directory, "candidate.apk")
    private val paused = File(directory, "paused")
    private val transfer = ResumableDownload(directory, client, release.size)

    val received: Long get() = if (candidate.exists()) candidate.length() else part.length()
    val isPaused: Boolean get() = paused.exists()
    val hasCandidate: Boolean get() = candidate.isFile

    fun pause() {
        Files.createDirectories(directory.toPath())
        paused.createNewFile()
    }

    fun resume() {
        Files.deleteIfExists(paused.toPath())
    }

    suspend fun fetch(onVerifying: suspend () -> Unit = {}): File? {
        Files.createDirectories(directory.toPath())
        if (isPaused) return null
        try {
            if (!candidate.exists()) {
                if (part.length() != release.size && !transfer.fetch(release.url, "Lucent-Android")) return null
                if (isPaused) return null
                Files.move(part.toPath(), candidate.toPath(), ATOMIC_MOVE)
            }
        } catch (badSize: UnexpectedDownloadSize) {
            discard()
            throw RejectedApk("Unexpected download size", badSize)
        }
        onVerifying()
        return verifiedFile()
    }

    /** Repeat just before handing off to Android, including after a return from system settings. */
    suspend fun verifiedFile(): File {
        try {
            if (!candidate.isFile || candidate.length() != release.size || digest() != release.sha256) {
                throw RejectedApk("APK integrity check failed")
            }
            currentCoroutineContext().ensureActive()
            inspect(candidate, release)
            return candidate
        } catch (invalid: RejectedApk) {
            discard()
            throw invalid
        }
    }

    private suspend fun digest(): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(65_536)
        candidate.inputStream().use { input ->
            while (true) {
                currentCoroutineContext().ensureActive()
                val count = input.read(buffer)
                if (count == -1) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().hex()
    }

    private fun discard() {
        for (file in listOf(candidate, part, File(directory, "validator"), File(directory, "size"))) {
            Files.deleteIfExists(file.toPath())
        }
    }
}
