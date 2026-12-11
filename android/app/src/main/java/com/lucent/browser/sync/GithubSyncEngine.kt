package com.lucent.browser.sync

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.lucent.browser.data.BookmarkEntry
import com.lucent.browser.data.EncryptedEnvelope
import com.lucent.browser.data.GithubUserProfile
import com.lucent.browser.data.PersistedSession
import com.lucent.browser.data.SyncBundlePayload
import com.lucent.browser.data.SyncedDeviceSnapshot
import com.lucent.browser.data.TabHandoffPayload
import com.lucent.browser.data.VaultPasswordEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.FormBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.UUID
import java.util.concurrent.TimeUnit

data class DeviceCodeResponse(
    val deviceCode: String,
    val userCode: String,
    val verificationUri: String,
    val expiresInSec: Int,
    val intervalSec: Int
)

sealed class DeviceTokenPollResult {
    data class Authorized(val accessToken: String) : DeviceTokenPollResult()
    data object Pending : DeviceTokenPollResult()
    data class SlowDown(val nextIntervalSec: Int) : DeviceTokenPollResult()
    data object Expired : DeviceTokenPollResult()
    data class Failed(val message: String) : DeviceTokenPollResult()
}

data class RemoteFileRead(
    val envelope: EncryptedEnvelope?,
    val sha: String?
)

data class RemoteDirEntry(
    val name: String,
    val path: String,
    val sha: String
)

data class RemoteDirResult(
    val notModified: Boolean,
    val etag: String?,
    val entries: List<RemoteDirEntry>
)

data class IncomingHandoffItem(
    val filePath: String,
    val sha: String,
    val payload: TabHandoffPayload
)

/**
 * Full GitHub REST + OAuth Device Flow client 100% compatible with Desktop Lucent v1.2.4:
 * - Same private repo: `<login>/lucent-browser-sync`
 * - Same paths: `profile/data.enc.json`, `devices/<deviceId>.enc.json`, `handoff/<targetId>/<id>.enc.json`
 * - Same zero-quota ETag (`If-None-Match` -> 304 Not Modified) handoff inbox polling
 */
class GithubSyncEngine(
    private val apiBaseUrl: String = "https://api.github.com",
    private val oauthBaseUrl: String = "https://github.com",
    private val appVersion: String = "1.3.0"
) {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    private val gson = CryptoEngine.gson

    private fun baseHeaders(token: String): Request.Builder =
        Request.Builder()
            .header("Authorization", "Bearer ${token.trim()}")
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .header("User-Agent", "Lucent-Browser-Android/$appVersion")

    // ==================== OAuth Device Flow ====================

    suspend fun requestDeviceCode(clientId: String): DeviceCodeResponse = withContext(Dispatchers.IO) {
        val body = FormBody.Builder()
            .add("client_id", clientId.trim())
            .add("scope", "repo read:user")
            .build()
        val req = Request.Builder()
            .url("${oauthBaseUrl.trimEnd('/')}/login/device/code")
            .header("Accept", "application/json")
            .header("User-Agent", "Lucent-Browser-Android/$appVersion")
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            val txt = resp.body?.string().orEmpty()
            val obj = JsonParser.parseString(txt).asJsonObject
            if (!resp.isSuccessful || !obj.has("device_code") || !obj.has("user_code")) {
                val err = obj.get("error_description")?.asString
                    ?: obj.get("error")?.asString
                    ?: "HTTP ${resp.code}"
                throw IllegalStateException("GitHub 设备流启动失败: $err")
            }
            DeviceCodeResponse(
                deviceCode = obj.get("device_code").asString,
                userCode = obj.get("user_code").asString,
                verificationUri = obj.get("verification_uri").asString,
                expiresInSec = obj.get("expires_in")?.asInt ?: 900,
                intervalSec = maxOf(5, obj.get("interval")?.asInt ?: 5)
            )
        }
    }

    suspend fun pollDeviceAccessToken(
        clientId: String,
        deviceCode: String,
        currentIntervalSec: Int
    ): DeviceTokenPollResult = withContext(Dispatchers.IO) {
        val body = FormBody.Builder()
            .add("client_id", clientId.trim())
            .add("device_code", deviceCode)
            .add("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
            .build()
        val req = Request.Builder()
            .url("${oauthBaseUrl.trimEnd('/')}/login/oauth/access_token")
            .header("Accept", "application/json")
            .header("User-Agent", "Lucent-Browser-Android/$appVersion")
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            val txt = resp.body?.string().orEmpty()
            val obj = JsonParser.parseString(txt).asJsonObject
            if (obj.has("access_token")) {
                return@withContext DeviceTokenPollResult.Authorized(obj.get("access_token").asString)
            }
            when (val err = obj.get("error")?.asString ?: "") {
                "authorization_pending" -> DeviceTokenPollResult.Pending
                "slow_down" -> DeviceTokenPollResult.SlowDown(
                    maxOf(currentIntervalSec + 5, obj.get("interval")?.asInt ?: (currentIntervalSec + 5))
                )
                "expired_token" -> DeviceTokenPollResult.Expired
                else -> DeviceTokenPollResult.Failed(
                    obj.get("error_description")?.asString ?: err.ifBlank { "授权取消" }
                )
            }
        }
    }

    // ==================== Identity & Private Sync Repo ====================

    suspend fun fetchUserProfile(token: String): GithubUserProfile = withContext(Dispatchers.IO) {
        val req = baseHeaders(token)
            .url("${apiBaseUrl.trimEnd('/')}/user")
            .get()
            .build()
        client.newCall(req).execute().use { resp ->
            val txt = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("GitHub 登录验证失败 HTTP ${resp.code}")
            }
            val obj = JsonParser.parseString(txt).asJsonObject
            val login = obj.get("login")?.asString.orEmpty()
            if (login.isBlank()) throw IllegalStateException("未获取到 GitHub 用户名")
            GithubUserProfile(
                id = obj.get("id")?.asLong ?: 0L,
                login = login,
                name = obj.get("name")?.takeIf { !it.isJsonNull }?.asString ?: login,
                avatarUrl = obj.get("avatar_url")?.takeIf { !it.isJsonNull }?.asString.orEmpty(),
                htmlUrl = obj.get("html_url")?.takeIf { !it.isJsonNull }?.asString ?: "https://github.com/$login"
            )
        }
    }

    suspend fun ensurePrivateSyncRepo(token: String, login: String, customRepo: String? = null): String =
        withContext(Dispatchers.IO) {
            val fullRepo = (customRepo?.trim().takeUnless { it.isNullOrBlank() } ?: "$login/lucent-browser-sync")
                .trim('/')
            val checkReq = baseHeaders(token)
                .url("${apiBaseUrl.trimEnd('/')}/repos/$fullRepo")
                .get()
                .build()
            client.newCall(checkReq).execute().use { resp ->
                if (resp.isSuccessful) return@withContext fullRepo
                if (resp.code != 404) {
                    throw IllegalStateException("检查同步库失败 HTTP ${resp.code}")
                }
            }
            val repoName = fullRepo.substringAfter('/', "lucent-browser-sync")
            val createJson = JsonObject().apply {
                addProperty("name", repoName)
                addProperty("private", true)
                addProperty("auto_init", true)
                addProperty("description", "Lucent Browser End-to-End Encrypted Sync Vault (AES-256-GCM)")
            }
            val createReq = baseHeaders(token)
                .url("${apiBaseUrl.trimEnd('/')}/user/repos")
                .post(createJson.toString().toRequestBody(jsonMediaType))
                .build()
            client.newCall(createReq).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("自动创建私有同步库失败 HTTP ${resp.code}")
                }
            }
            fullRepo
        }

    // ==================== Encrypted Contents API ====================

    suspend fun readEncryptedFile(token: String, repo: String, relPath: String): RemoteFileRead =
        withContext(Dispatchers.IO) {
            val clean = relPath.trimStart('/')
            val req = baseHeaders(token)
                .url("${apiBaseUrl.trimEnd('/')}/repos/$repo/contents/$clean")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (resp.code == 404) return@withContext RemoteFileRead(null, null)
                val txt = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IllegalStateException("读取 $clean 失败 HTTP ${resp.code}")
                }
                val obj = JsonParser.parseString(txt).asJsonObject
                val sha = obj.get("sha")?.takeIf { !it.isJsonNull }?.asString
                val b64 = obj.get("content")?.takeIf { !it.isJsonNull }?.asString
                    ?.replace("\n", "")?.replace("\r", "")
                if (b64.isNullOrBlank()) return@withContext RemoteFileRead(null, sha)
                val decoded = String(Base64.getDecoder().decode(b64), StandardCharsets.UTF_8)
                val env = gson.fromJson(decoded, EncryptedEnvelope::class.java)
                RemoteFileRead(env, sha)
            }
        }

    suspend fun writeEncryptedFile(
        token: String,
        repo: String,
        relPath: String,
        envelope: EncryptedEnvelope,
        commitMessage: String,
        knownSha: String? = null
    ) = withContext(Dispatchers.IO) {
        val clean = relPath.trimStart('/')
        val rawJson = gson.toJson(envelope)
        val b64 = Base64.getEncoder().encodeToString(rawJson.toByteArray(StandardCharsets.UTF_8))

        fun doPut(sha: String?): Int {
            val payload = JsonObject().apply {
                addProperty("message", commitMessage)
                addProperty("content", b64)
                if (!sha.isNullOrBlank()) addProperty("sha", sha)
            }
            val req = baseHeaders(token)
                .url("${apiBaseUrl.trimEnd('/')}/repos/$repo/contents/$clean")
                .put(payload.toString().toRequestBody(jsonMediaType))
                .build()
            return client.newCall(req).execute().use { it.code }
        }

        var shaToUse = knownSha
        if (shaToUse.isNullOrBlank()) {
            shaToUse = runCatching { readEncryptedFile(token, repo, clean).sha }.getOrNull()
        }
        var code = doPut(shaToUse)
        if (code == 409 || code == 422) {
            val refreshed = runCatching { readEncryptedFile(token, repo, clean).sha }.getOrNull()
            if (!refreshed.isNullOrBlank() && refreshed != shaToUse) {
                code = doPut(refreshed)
            }
        }
        if (code !in 200..299) {
            throw IllegalStateException("写入 $clean 失败 HTTP $code")
        }
    }

    suspend fun listDirectory(
        token: String,
        repo: String,
        relDir: String,
        etag: String? = null
    ): RemoteDirResult = withContext(Dispatchers.IO) {
        val clean = relDir.trim('/')
        val builder = baseHeaders(token)
            .url("${apiBaseUrl.trimEnd('/')}/repos/$repo/contents/$clean")
            .get()
        if (!etag.isNullOrBlank()) {
            builder.header("If-None-Match", etag)
        }
        client.newCall(builder.build()).execute().use { resp ->
            if (resp.code == 304) {
                return@withContext RemoteDirResult(true, etag, emptyList())
            }
            if (resp.code == 404) {
                return@withContext RemoteDirResult(false, null, emptyList())
            }
            val txt = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("列举目录 $clean 失败 HTTP ${resp.code}")
            }
            val nextEtag = resp.header("ETag")
            val parsed = JsonParser.parseString(txt)
            val entries = mutableListOf<RemoteDirEntry>()
            if (parsed is JsonArray) {
                for (el in parsed) {
                    val o = el.asJsonObject
                    val type = o.get("type")?.asString
                    val name = o.get("name")?.asString.orEmpty()
                    val path = o.get("path")?.asString.orEmpty()
                    val sha = o.get("sha")?.asString.orEmpty()
                    if (type == "file" && name.endsWith(".enc.json")) {
                        entries.add(RemoteDirEntry(name, path, sha))
                    }
                }
            }
            RemoteDirResult(false, nextEtag, entries)
        }
    }

    suspend fun deleteFile(token: String, repo: String, relPath: String, sha: String, message: String) =
        withContext(Dispatchers.IO) {
            val clean = relPath.trimStart('/')
            val delSha = sha.ifBlank {
                runCatching { readEncryptedFile(token, repo, clean).sha }.getOrNull().orEmpty()
            }
            if (delSha.isBlank()) return@withContext
            val body = JsonObject().apply {
                addProperty("message", message)
                addProperty("sha", delSha)
            }
            val req = baseHeaders(token)
                .url("${apiBaseUrl.trimEnd('/')}/repos/$repo/contents/$clean")
                .delete(body.toString().toRequestBody(jsonMediaType))
                .build()
            runCatching { client.newCall(req).execute().close() }
        }

    // ==================== High-Level Sync & Cross-Device Handoff ====================

    suspend fun syncBookmarksAndPasswords(
        token: String,
        repo: String,
        passphrase: String,
        deviceName: String,
        localBookmarks: List<BookmarkEntry>
    ): Pair<List<BookmarkEntry>, List<VaultPasswordEntry>> {
        val dataPath = "profile/data.enc.json"
        var remote = readEncryptedFile(token, repo, dataPath)
        if (remote.envelope == null) {
            val legacy = runCatching { readEncryptedFile(token, repo, "lucent-sync-vault.enc.json") }.getOrNull()
            if (legacy?.envelope != null) remote = RemoteFileRead(legacy.envelope, null)
        }

        val remoteBundle = if (remote.envelope != null) {
            CryptoEngine.decryptEnvelope(remote.envelope, passphrase, SyncBundlePayload::class.java)
        } else {
            null
        }

        // Merge bookmarks by URL while preserving all desktop-only fields (workflows/pageMods/vault/etc.)
        val byUrl = LinkedHashMap<String, BookmarkEntry>()
        remoteBundle?.bookmarks.orEmpty().forEach { if (it.url.isNotBlank()) byUrl[it.url] = it }
        localBookmarks.forEach { if (it.url.isNotBlank() && !byUrl.containsKey(it.url)) byUrl[it.url] = it }
        val mergedBookmarks = byUrl.values.toList()

        val nextBundle = (remoteBundle ?: SyncBundlePayload()).copy(
            exportedAt = System.currentTimeMillis(),
            bookmarks = mergedBookmarks
        )
        val nextEnv = CryptoEngine.encryptEnvelope(nextBundle, passphrase)
        writeEncryptedFile(
            token = token,
            repo = repo,
            relPath = dataPath,
            envelope = nextEnv,
            commitMessage = "sync(profile-android): $deviceName",
            knownSha = remote.sha
        )

        val passwords = CryptoEngine.parseVaultCsv(remoteBundle?.vaultPortableJson)
        return mergedBookmarks to passwords
    }

    suspend fun pushDeviceSnapshot(
        token: String,
        repo: String,
        passphrase: String,
        snapshot: SyncedDeviceSnapshot
    ) {
        val env = CryptoEngine.encryptEnvelope(snapshot, passphrase)
        writeEncryptedFile(
            token = token,
            repo = repo,
            relPath = "devices/${snapshot.deviceId}.enc.json",
            envelope = env,
            commitMessage = "sync(device): ${snapshot.deviceName} (${snapshot.tabCount} tabs, ${snapshot.groupCount} groups)"
        )
    }

    suspend fun fetchAllDevices(
        token: String,
        repo: String,
        passphrase: String,
        myDeviceId: String
    ): List<SyncedDeviceSnapshot> {
        val dir = listDirectory(token, repo, "devices")
        val list = mutableListOf<SyncedDeviceSnapshot>()
        for (entry in dir.entries) {
            runCatching {
                val read = readEncryptedFile(token, repo, entry.path)
                if (read.envelope != null) {
                    val snap = CryptoEngine.decryptEnvelope(
                        read.envelope,
                        passphrase,
                        SyncedDeviceSnapshot::class.java
                    )
                    if (snap.deviceId.isNotBlank()) list.add(snap)
                }
            }
        }
        return list.sortedWith(
            compareBy<SyncedDeviceSnapshot> { if (it.deviceId == myDeviceId) 0 else 1 }
                .thenByDescending { it.updatedAt }
        )
    }

    suspend fun sendHandoffToDevice(
        token: String,
        repo: String,
        passphrase: String,
        fromDeviceId: String,
        fromDeviceName: String,
        targetDeviceId: String,
        scope: String,
        label: String,
        session: PersistedSession
    ): TabHandoffPayload {
        val id = "ho-${java.lang.Long.toString(System.currentTimeMillis(), 36)}-${UUID.randomUUID().toString().take(6)}"
        val payload = TabHandoffPayload(
            id = id,
            fromDeviceId = fromDeviceId,
            fromDeviceName = fromDeviceName,
            toDeviceId = targetDeviceId,
            scope = scope,
            label = label,
            createdAt = System.currentTimeMillis(),
            spaceCount = session.spaces.size,
            groupCount = session.tabGroups.size,
            tabCount = session.tabs.size,
            session = session
        )
        val env = CryptoEngine.encryptEnvelope(payload, passphrase)
        writeEncryptedFile(
            token = token,
            repo = repo,
            relPath = "handoff/$targetDeviceId/$id.enc.json",
            envelope = env,
            commitMessage = "handoff: $fromDeviceName -> $targetDeviceId (${payload.tabCount} tabs)"
        )
        return payload
    }

    suspend fun pollIncomingHandoffs(
        token: String,
        repo: String,
        passphrase: String,
        myDeviceId: String,
        lastEtag: String?,
        consumedIds: Set<String>
    ): Triple<Boolean, String?, List<IncomingHandoffItem>> {
        val dir = listDirectory(token, repo, "handoff/$myDeviceId", lastEtag)
        if (dir.notModified) return Triple(true, lastEtag, emptyList())
        val items = mutableListOf<IncomingHandoffItem>()
        for (entry in dir.entries.sortedBy { it.name }) {
            val fileId = entry.name.removeSuffix(".enc.json")
            if (consumedIds.contains(fileId)) {
                deleteFile(token, repo, entry.path, entry.sha, "handoff(cleanup): $fileId")
                continue
            }
            val read = readEncryptedFile(token, repo, entry.path)
            val env = read.envelope ?: continue
            val payload = CryptoEngine.decryptEnvelope(env, passphrase, TabHandoffPayload::class.java)
            items.add(IncomingHandoffItem(entry.path, read.sha ?: entry.sha, payload))
        }
        return Triple(false, dir.etag, items)
    }
}
