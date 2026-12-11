package com.lucent.browser.data

import android.content.Context
import android.os.Build
import com.google.gson.GsonBuilder
import com.google.gson.reflect.TypeToken
import java.io.File
import java.util.UUID

/**
 * Atomic JSON local persistence inside app-private filesDir (zero external storage permissions needed).
 */
class LocalStore(context: Context) {
    private val dir = File(context.filesDir, "lucent-data").apply { mkdirs() }
    private val gson = GsonBuilder().setPrettyPrinting().create()

    private val configFile = File(dir, "config.json")
    private val sessionFile = File(dir, "session.json")
    private val bookmarksFile = File(dir, "bookmarks.json")
    private val passwordsFile = File(dir, "synced-passwords.json")

    private fun writeAtomic(file: File, text: String) {
        val tmp = File(file.parentFile, "${file.name}.tmp")
        tmp.writeText(text, Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(text, Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun loadConfig(): MobileAppConfig {
        val defaultDeviceName = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL} (Android)"
        val loaded = runCatching {
            if (!configFile.exists()) null
            else gson.fromJson(configFile.readText(Charsets.UTF_8), MobileAppConfig::class.java)
        }.getOrNull() ?: MobileAppConfig()

        val withIds = loaded.copy(
            deviceId = loaded.deviceId.ifBlank { "dev-and-${UUID.randomUUID().toString().take(8)}" },
            deviceName = loaded.deviceName.ifBlank { defaultDeviceName }
        )
        if (withIds != loaded) saveConfig(withIds)
        return withIds
    }

    fun saveConfig(cfg: MobileAppConfig) {
        runCatching { writeAtomic(configFile, gson.toJson(cfg)) }
    }

    fun loadSession(): PersistedSession? {
        return runCatching {
            if (!sessionFile.exists()) return null
            gson.fromJson(sessionFile.readText(Charsets.UTF_8), PersistedSession::class.java)
        }.getOrNull()
    }

    fun saveSession(session: PersistedSession) {
        runCatching { writeAtomic(sessionFile, gson.toJson(session)) }
    }

    fun loadBookmarks(): List<BookmarkEntry> {
        return runCatching {
            if (!bookmarksFile.exists()) return emptyList()
            val type = object : TypeToken<List<BookmarkEntry>>() {}.type
            gson.fromJson<List<BookmarkEntry>>(bookmarksFile.readText(Charsets.UTF_8), type) ?: emptyList()
        }.getOrDefault(emptyList())
    }

    fun saveBookmarks(items: List<BookmarkEntry>) {
        runCatching { writeAtomic(bookmarksFile, gson.toJson(items)) }
    }

    fun loadSyncedPasswords(): List<VaultPasswordEntry> {
        return runCatching {
            if (!passwordsFile.exists()) return emptyList()
            val type = object : TypeToken<List<VaultPasswordEntry>>() {}.type
            gson.fromJson<List<VaultPasswordEntry>>(passwordsFile.readText(Charsets.UTF_8), type) ?: emptyList()
        }.getOrDefault(emptyList())
    }

    fun saveSyncedPasswords(items: List<VaultPasswordEntry>) {
        runCatching { writeAtomic(passwordsFile, gson.toJson(items)) }
    }
}
