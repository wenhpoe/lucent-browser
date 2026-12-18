package com.lucent.browser.data

/**
 * Data models matching Desktop Lucent Browser v1.2.4 JSON schemas 1:1
 * so Windows / macOS / Android share encrypted GitHub Sync files seamlessly.
 */

enum class LucentThemeId(val id: String, val label: String, val isDark: Boolean) {
    ALABASTER("alabaster", "素白雪花石", false),
    GRAPHITE("graphite", "深邃石墨", true),
    MIST("mist", "霞光冰川", false),
    SAGE("sage", "松烟流玉", false);

    companion object {
        fun fromId(raw: String?): LucentThemeId =
            when (raw) {
                "obsidian" -> GRAPHITE
                "dawn" -> MIST
                else -> entries.firstOrNull { it.id == raw } ?: GRAPHITE
            }
    }
}

enum class SearchEngine(val id: String, val label: String, val template: String) {
    BING("bing", "必应 Bing", "https://www.bing.com/search?q=%s"),
    GOOGLE("google", "Google", "https://www.google.com/search?q=%s"),
    BAIDU("baidu", "百度", "https://www.baidu.com/s?wd=%s"),
    DUCKDUCKGO("duckduckgo", "DuckDuckGo", "https://duckduckgo.com/?q=%s");

    companion object {
        fun fromId(raw: String?): SearchEngine =
            entries.firstOrNull { it.id == raw } ?: BING
    }
}

enum class TabGroupColor(val id: String, val label: String, val argb: Long) {
    BLUE("blue", "海蓝", 0xFF3B82F6),
    INDIGO("indigo", "靛青", 0xFF6366F1),
    VIOLET("violet", "星紫", 0xFF8B5CF6),
    ROSE("rose", "绯红", 0xFFF43F5E),
    AMBER("amber", "琥珀", 0xFFF59E0B),
    EMERALD("emerald", "翡翠", 0xFF10B981),
    CYAN("cyan", "冰青", 0xFF06B6D4),
    SLATE("slate", "岩灰", 0xFF64748B);

    companion object {
        fun fromId(raw: String?): TabGroupColor =
            entries.firstOrNull { it.id == raw } ?: BLUE
    }
}

data class BrowserSpace(
    val id: String,
    val name: String,
    val customName: Boolean = false,
    val isolated: Boolean = false,
    val activeTabId: String? = null,
    val splitTabId: String? = null,
    val splitRatio: Double = 0.5,
    val lastActiveAt: Long = System.currentTimeMillis()
)

data class BrowserTabGroup(
    val id: String,
    val name: String,
    val color: String = "blue",
    val collapsed: Boolean = false
)

data class BrowserTab(
    val id: String,
    val spaceId: String,
    val url: String,
    val title: String,
    val favicon: String? = null,
    val groupId: String? = null,
    val isPinned: Boolean = false,
    val zoomFactor: Double = 1.0,
    val lastActiveAt: Long = System.currentTimeMillis(),
    // Ephemeral runtime state (ignored on sync)
    @Transient val isLoading: Boolean = false,
    @Transient val progress: Int = 0,
    @Transient val canGoBack: Boolean = false,
    @Transient val canGoForward: Boolean = false,
    @Transient val isHibernated: Boolean = false,
    @Transient val desktopMode: Boolean = false,
    @Transient val blockedCount: Int = 0,
    @Transient val bilingualTranslated: Boolean = false
) {
    val isNewTab: Boolean
        get() = url.isBlank() || url.startsWith("lucent://newtab")
}

data class PersistedSession(
    val receivedIds: List<String> = emptyList(),
    val version: Int = 1,
    val savedAt: Long = System.currentTimeMillis(),
    val activeSpaceId: String = "space-1",
    val activeTabId: String? = null,
    val spaces: List<BrowserSpace> = emptyList(),
    val tabGroups: List<BrowserTabGroup> = emptyList(),
    val tabs: List<BrowserTab> = emptyList()
)

data class BookmarkEntry(
    val id: String,
    val url: String,
    val title: String,
    val folder: String = "默认收藏",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long? = null
)

data class VaultPasswordEntry(
    val id: String,
    val origin: String,
    val title: String,
    val username: String,
    val password: String
)

// ==================== Desktop v1.2.4 Compatible Sync Wire Models ====================

data class EncryptedEnvelope(
    val v: Int = 1,
    val algo: String = "aes-256-gcm",
    val salt: String,
    val iv: String,
    val tag: String,
    val ciphertext: String,
    val updatedAt: Long = System.currentTimeMillis()
)

data class SyncBundlePayload(
    val version: Int = 1,
    val exportedAt: Long = System.currentTimeMillis(),
    val tombstones: Map<String, Map<String, Long>> = emptyMap(),
    val bookmarks: List<BookmarkEntry> = emptyList(),
    val autofillProfiles: List<Map<String, Any?>> = emptyList(),
    val workflows: List<Map<String, Any?>> = emptyList(),
    val pageMods: List<Map<String, Any?>> = emptyList(),
    val watches: List<Map<String, Any?>> = emptyList(),
    val containers: List<Map<String, Any?>> = emptyList(),
    val rssFeeds: List<Map<String, Any?>> = emptyList(),
    val vaultPortableJson: String? = null
)

data class SyncedDeviceSnapshot(
    val deviceId: String,
    val deviceName: String,
    val platform: String = "android",
    val appVersion: String = com.lucent.browser.BuildConfig.VERSION_NAME,
    val updatedAt: Long = System.currentTimeMillis(),
    val spaceCount: Int = 0,
    val groupCount: Int = 0,
    val tabCount: Int = 0,
    val session: PersistedSession = PersistedSession()
)

data class TabHandoffPayload(
    val id: String,
    val fromDeviceId: String,
    val fromDeviceName: String,
    val toDeviceId: String,
    val scope: String = "all",
    val label: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val spaceCount: Int = 0,
    val groupCount: Int = 0,
    val tabCount: Int = 0,
    val session: PersistedSession = PersistedSession()
)

data class HandoffActivity(
    val id: String,
    val direction: String, // "sent" | "received"
    val peerDeviceName: String,
    val label: String,
    val tabCount: Int,
    val groupCount: Int,
    val spaceCount: Int,
    val timestamp: Long = System.currentTimeMillis()
)

data class GithubUserProfile(
    val id: Long = 0,
    val login: String = "",
    val name: String = "",
    val avatarUrl: String = "",
    val htmlUrl: String = ""
)

data class GithubDeviceAuthState(
    val status: String = "idle", // idle | pending | authorized | expired | error
    val userCode: String? = null,
    val verificationUri: String? = null,
    val expiresAt: Long? = null,
    val error: String? = null
)

data class AiConfig(
    val provider: String = "deepseek", // deepseek | openai
    val apiKey: String = "",
    val baseUrl: String = "https://api.deepseek.com/v1",
    val model: String = "deepseek-chat"
)

data class AiChatMessage(
    val id: String,
    val role: String, // user | assistant
    val content: String,
    val timestamp: Long = System.currentTimeMillis()
)

data class MobileAppConfig(
    val themeId: String = LucentThemeId.ALABASTER.id,
    val saveHistory: Boolean = true,
    val compactTabs: Boolean = false,
    val shortcuts: List<Site> = defaultLinks,
    val toolbar: List<String> = defaultDock.map { it.name },
    val searchEngineId: String = SearchEngine.BING.id,
    val adBlockEnabled: Boolean = true,
    val deviceId: String = "",
    val deviceName: String = "",
    val githubOAuthClientId: String = "",
    val githubToken: String = "",
    val githubRepo: String = "",
    val githubUser: GithubUserProfile? = null,
    val syncPassphrase: String = "",
    val autoReceiveHandoff: Boolean = true,
    val lastSyncedAt: Long? = null,
    val lastSyncStatus: String? = null,
    val lastSyncError: String? = null,
    val bookmarkDeletions: Map<String, Long> = emptyMap(),
    val consumedHandoffIds: List<String> = emptyList(),
    val recentHandoffs: List<HandoffActivity> = emptyList(),
    val ai: AiConfig = AiConfig()
)
