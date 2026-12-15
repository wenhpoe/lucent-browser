package com.lucent.browser.data

import android.content.Context
import android.os.Build
import com.google.gson.GsonBuilder
import com.google.gson.reflect.TypeToken
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.util.UUID

/**
 * Atomic JSON local persistence inside app-private filesDir (zero external storage permissions needed).
 */
class LocalStore internal constructor(private val dir: File) {
    constructor(context: Context) : this(File(context.filesDir, "lucent-data").apply { mkdirs() })
    private val gson = GsonBuilder().setPrettyPrinting().create()

    private val configFile = File(dir, "config.json")
    private val sessionFile = File(dir, "session.json")
    private val bookmarksFile = File(dir, "bookmarks.json")
    private val passwordsFile = File(dir, "synced-passwords.json")
    var failure: String? = null
        private set
    private val blocked = mutableSetOf<File>()

    private fun writeAtomic(file: File, text: String): Boolean = runCatching {
        check(file !in blocked) { "读取失败，已保护原文件" }
        val temp = File(dir, file.name + ".tmp")
        temp.outputStream().use {
            it.write(text.toByteArray())
            it.fd.sync()
        }
        if (file.exists()) {
            val copy = File(dir, file.name + ".bak.tmp")
            file.copyTo(copy, overwrite = true)
            Files.move(copy.toPath(), File(dir, file.name + ".bak").toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        }
        Files.move(temp.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        true
    }.getOrElse {
        failure = "保存失败 · " + file.name + " · " + it.javaClass.simpleName
        false
    }

    private inline fun <reified T> read(file: File): T? {
        for (source in listOf(file, File(dir, file.name + ".bak"))) {
            if (!source.exists()) continue
            try {
                val value = requireNotNull(gson.fromJson<T>(source.readText(), object : TypeToken<T>() {}.type))
                if (source != file && file !in blocked) writeAtomic(file, gson.toJson(value))
                return value
            } catch (error: Exception) {
                failure = "读取失败 · " + source.name
                if (error is java.io.IOException || !source.renameTo(File(dir, source.name + ".corrupt." + System.currentTimeMillis()))) {
                    blocked.add(file)
                }
            }
        }
        return null
    }

    fun loadConfig(): MobileAppConfig {
        val defaultDeviceName = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL} (Android)"
        val loaded = read<MobileAppConfig>(configFile) ?: MobileAppConfig()

        val withIds = loaded.copy(
            deviceId = loaded.deviceId.ifBlank { "dev-and-${UUID.randomUUID().toString().take(8)}" },
            deviceName = loaded.deviceName.ifBlank { defaultDeviceName }
        )
        if (withIds != loaded) saveConfig(withIds)
        return withIds
    }
    fun saveConfig(cfg: MobileAppConfig) = writeAtomic(configFile, gson.toJson(cfg))
    fun loadSession() = read<PersistedSession>(sessionFile)
    fun saveSession(session: PersistedSession) = writeAtomic(sessionFile, gson.toJson(session))
    fun loadBookmarks() = read<List<BookmarkEntry>>(bookmarksFile).orEmpty()
    fun saveBookmarks(items: List<BookmarkEntry>) = writeAtomic(bookmarksFile, gson.toJson(items))
    fun loadSyncedPasswords() = read<List<VaultPasswordEntry>>(passwordsFile).orEmpty()
    fun saveSyncedPasswords(items: List<VaultPasswordEntry>) = writeAtomic(passwordsFile, gson.toJson(items))

    data class LocalProfile(
        val bookmarks: List<BookmarkEntry>,
        val deleted: Map<String, Long>,
        val session: PersistedSession
    )

    fun saveProfile(id: Long, profile: LocalProfile) =
        writeAtomic(File(dir, "profile-$id.json"), gson.toJson(profile))

    fun loadProfile(id: Long): LocalProfile? = read(File(dir, "profile-$id.json"))

    fun clearAccount() {
        for (file in listOf(passwordsFile, configFile, sessionFile, bookmarksFile)) {
            for (suffix in listOf("", ".bak", ".tmp", ".bak.tmp")) {
                val path = File(dir, file.name + suffix)
                if (path.exists() && !path.delete()) failure = "清理失败 · " + path.name
            }
        }
    }
}
