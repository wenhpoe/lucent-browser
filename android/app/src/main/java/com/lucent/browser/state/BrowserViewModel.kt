package com.lucent.browser.state

import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.view.View
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.gson.JsonParser
import com.lucent.browser.BuildConfig
import com.lucent.browser.ai.AiClient
import com.lucent.browser.data.AiChatMessage
import com.lucent.browser.data.AiConfig
import com.lucent.browser.data.BookmarkEntry
import com.lucent.browser.data.BrowserSpace
import com.lucent.browser.data.BrowserTab
import com.lucent.browser.data.BrowserTabGroup
import com.lucent.browser.data.GithubDeviceAuthState
import com.lucent.browser.data.HandoffActivity
import com.lucent.browser.data.LocalStore
import com.lucent.browser.data.LucentThemeId
import com.lucent.browser.data.MobileAppConfig
import com.lucent.browser.data.PersistedSession
import com.lucent.browser.data.SearchEngine
import com.lucent.browser.data.SyncedDeviceSnapshot
import com.lucent.browser.data.VaultPasswordEntry
import com.lucent.browser.sync.DeviceTokenPollResult
import com.lucent.browser.sync.GithubSyncEngine
import com.lucent.browser.webview.WebViewCallbacks
import com.lucent.browser.webview.WebViewPool
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.net.URLEncoder
import java.util.UUID

data class BrowserUiState(
    val config: MobileAppConfig = MobileAppConfig(),
    val spaces: List<BrowserSpace> = emptyList(),
    val tabGroups: List<BrowserTabGroup> = emptyList(),
    val tabs: List<BrowserTab> = emptyList(),
    val activeSpaceId: String = "space-1",
    val activeTabId: String? = null,
    val bookmarks: List<BookmarkEntry> = emptyList(),
    val syncedPasswords: List<VaultPasswordEntry> = emptyList(),
    val devices: List<SyncedDeviceSnapshot> = emptyList(),
    val authState: GithubDeviceAuthState = GithubDeviceAuthState(),
    val isSyncing: Boolean = false,
    val aiMessages: List<AiChatMessage> = emptyList(),
    val isAiStreaming: Boolean = false,
    val aiAttachPage: Boolean = true,
    val toastMessage: String? = null
) {
    val activeTab: BrowserTab?
        get() = tabs.firstOrNull { it.id == activeTabId }
    val activeSpaceTabs: List<BrowserTab>
        get() = tabs.filter { it.spaceId == activeSpaceId }
    val activeSpace: BrowserSpace?
        get() = spaces.firstOrNull { it.id == activeSpaceId }
    val theme: LucentThemeId
        get() = LucentThemeId.fromId(config.themeId)
    val searchEngine: SearchEngine
        get() = SearchEngine.fromId(config.searchEngineId)
    val isGithubSignedIn: Boolean
        get() = config.githubUser != null && config.githubToken.isNotBlank()
}

class BrowserViewModel(app: Application) : AndroidViewModel(app) {
    private val store = LocalStore(app)
    private val syncEngine = GithubSyncEngine(appVersion = BuildConfig.VERSION_NAME)
    private val aiClient = AiClient()

    private val _uiState = MutableStateFlow(BrowserUiState())
    val uiState: StateFlow<BrowserUiState> = _uiState.asStateFlow()

    var fileChooserHandler: ((ValueCallback<Array<Uri>>, WebChromeClient.FileChooserParams) -> Boolean)? = null
    var fullscreenEnterHandler: ((View, WebChromeClient.CustomViewCallback) -> Unit)? = null
    var fullscreenExitHandler: (() -> Unit)? = null

    val webViewPool: WebViewPool = WebViewPool(
        context = app,
        callbacks = object : WebViewCallbacks {
            override fun onTabUrlChanged(tabId: String, url: String) {
                mutateTab(tabId) { it.copy(url = url, isHibernated = false) }
                schedulePersist()
            }

            override fun onTabTitleChanged(tabId: String, title: String) {
                mutateTab(tabId) { it.copy(title = title) }
                schedulePersist()
            }

            override fun onTabLoadingChanged(tabId: String, loading: Boolean, progress: Int) {
                mutateTab(tabId) { it.copy(isLoading = loading, progress = progress) }
            }

            override fun onTabNavStateChanged(tabId: String, canGoBack: Boolean, canGoForward: Boolean) {
                mutateTab(tabId) { it.copy(canGoBack = canGoBack, canGoForward = canGoForward) }
            }

            override fun onAdBlocked(tabId: String) {
                mutateTab(tabId) { it.copy(blockedCount = it.blockedCount + 1) }
            }

            override fun onOpenNewTab(url: String) {
                createTab(url, activate = true)
            }

            override fun onShowFileChooser(
                callback: ValueCallback<Array<Uri>>,
                params: WebChromeClient.FileChooserParams
            ): Boolean = fileChooserHandler?.invoke(callback, params) ?: false

            override fun onEnterFullscreen(view: View, callback: WebChromeClient.CustomViewCallback) {
                fullscreenEnterHandler?.invoke(view, callback)
            }

            override fun onExitFullscreen() {
                fullscreenExitHandler?.invoke()
            }

            override fun onDownloadRequested(
                url: String,
                userAgent: String,
                contentDisposition: String,
                mimeType: String
            ) {
                val ok = webViewPool.enqueueSystemDownload(url, userAgent, contentDisposition, mimeType)
                showToast(if (ok) "已加入系统下载管理器" else "启动下载失败")
            }
        }
    )

    private val accountGeneration = AccountGeneration()
    private var syncJob: Job? = null
    private var loginJob: Job? = null
    private var checkingInbox = false
    private var receipts = emptySet<String>()
    private var persistJob: Job? = null
    private var deviceAuthJob: Job? = null
    private var handoffPollJob: Job? = null
    private var handoffEtag: String? = null
    private var spaceSeq = 2
    private var groupSeq = 1
    private var tabSeq = 2

    init {
        val cfg = store.loadConfig()
        webViewPool.adBlockEnabled = cfg.adBlockEnabled
        val bookmarks = store.loadBookmarks()
        val passwords = if (cfg.githubToken.isBlank()) emptyList() else store.loadSyncedPasswords()
        val savedSession = store.loadSession()
        receipts = savedSession?.receivedIds.orEmpty().toSet()

        val initialSession = if (savedSession != null && savedSession.tabs.isNotEmpty()) {
            savedSession
        } else {
            val sp = BrowserSpace(id = "space-1", name = "Space", customName = false, activeTabId = "tab-1")
            val tb = BrowserTab(id = "tab-1", spaceId = "space-1", url = "lucent://newtab", title = "新标签页")
            PersistedSession(activeSpaceId = sp.id, activeTabId = tb.id, spaces = listOf(sp), tabs = listOf(tb))
        }

        advanceCounters(initialSession)

        val activeTabId = initialSession.activeTabId
            ?.takeIf { id -> initialSession.tabs.any { it.id == id } }
            ?: initialSession.tabs.firstOrNull()?.id

        // Restore non-active tabs hibernated at 0 MB RAM
        val hydratedTabs = initialSession.tabs.map { t ->
            t.copy(isHibernated = !t.isNewTab && t.id != activeTabId)
        }

        _uiState.value = BrowserUiState(
            config = cfg,
            spaces = initialSession.spaces,
            tabGroups = initialSession.tabGroups,
            tabs = hydratedTabs,
            activeSpaceId = initialSession.activeSpaceId,
            activeTabId = activeTabId,
            bookmarks = bookmarks,
            syncedPasswords = passwords
        )

        store.failure?.let { showToast(it) }
        startHandoffPollerIfReady()
    }

    override fun onCleared() {
        super.onCleared()
        deviceAuthJob?.cancel()
        handoffPollJob?.cancel()
        persistSessionNow()
        webViewPool.destroyAll()
    }

    // ==================== Toast & Clipboard ====================

    fun showToast(msg: String) {
        _uiState.update { it.copy(toastMessage = msg) }
        viewModelScope.launch {
            delay(3200)
            _uiState.update { if (it.toastMessage == msg) it.copy(toastMessage = null) else it }
        }
    }

    fun dismissToast() {
        _uiState.update { it.copy(toastMessage = null) }
    }

    fun copyText(label: String, text: String) {
        val cm = getApplication<Application>().getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, text))
        showToast("已复制$label")
    }

    // ==================== Navigation, Tabs, Spaces & Colored Groups ====================

    fun normalizeInputToUrl(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return "lucent://newtab"
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("lucent://")) {
            return trimmed
        }
        val looksLikeDomain =
            !trimmed.contains(' ') && (trimmed.contains('.') || trimmed.startsWith("localhost"))
        if (looksLikeDomain) {
            return if (trimmed.startsWith("localhost") || trimmed.matches(Regex("^\\d+\\.\\d+\\.\\d+\\.\\d+.*"))) {
                "http://$trimmed"
            } else {
                "https://$trimmed"
            }
        }
        val q = URLEncoder.encode(trimmed, "UTF-8")
        return _uiState.value.searchEngine.template.replace("%s", q)
    }

    fun navigateActive(input: String) {
        val url = normalizeInputToUrl(input)
        val cur = _uiState.value.activeTab
        if (cur == null) {
            createTab(url, activate = true)
            return
        }
        mutateTab(cur.id) {
            it.copy(
                url = url,
                title = if (url.startsWith("lucent://")) "新标签页" else url.removePrefix("https://").removePrefix("http://"),
                isHibernated = false,
                bilingualTranslated = false,
                blockedCount = 0
            )
        }
        if (url.startsWith("lucent://")) {
            webViewPool.destroyTab(cur.id)
        } else {
            val wv = webViewPool.getOrCreate(cur.id, url, cur.desktopMode)
            if (wv.url != url) wv.loadUrl(url)
        }
        schedulePersist()
    }

    fun createTab(
        url: String = "lucent://newtab",
        activate: Boolean = true,
        spaceId: String = _uiState.value.activeSpaceId,
        groupId: String? = null
    ): String {
        val id = "tab-${tabSeq++}"
        val cleanUrl = if (url.isBlank()) "lucent://newtab" else url
        val tab = BrowserTab(
            id = id,
            spaceId = spaceId,
            url = cleanUrl,
            title = if (cleanUrl.startsWith("lucent://")) "新标签页" else cleanUrl.removePrefix("https://").removePrefix("http://"),
            groupId = groupId,
            isHibernated = !activate && !cleanUrl.startsWith("lucent://")
        )
        _uiState.update { st ->
            val nextSpaces = if (activate) {
                st.spaces.map { if (it.id == spaceId) it.copy(activeTabId = id, lastActiveAt = System.currentTimeMillis()) else it }
            } else st.spaces
            st.copy(
                tabs = st.tabs + tab,
                spaces = nextSpaces,
                activeSpaceId = if (activate) spaceId else st.activeSpaceId,
                activeTabId = if (activate) id else st.activeTabId
            )
        }
        schedulePersist()
        return id
    }

    fun switchTab(tabId: String) {
        val target = _uiState.value.tabs.firstOrNull { it.id == tabId } ?: return
        _uiState.update { st ->
            st.copy(
                activeSpaceId = target.spaceId,
                activeTabId = tabId,
                tabs = st.tabs.map { if (it.id == tabId) it.copy(isHibernated = false, lastActiveAt = System.currentTimeMillis()) else it },
                spaces = st.spaces.map { if (it.id == target.spaceId) it.copy(activeTabId = tabId) else it }
            )
        }
        schedulePersist()
    }

    fun closeTab(tabId: String) {
        webViewPool.destroyTab(tabId)
        _uiState.update { st ->
            val closing = st.tabs.firstOrNull { it.id == tabId } ?: return@update st
            val remaining = st.tabs.filterNot { it.id == tabId }
            val sameSpace = remaining.filter { it.spaceId == closing.spaceId }
            if (sameSpace.isEmpty()) {
                val freshId = "tab-${tabSeq++}"
                val fresh = BrowserTab(id = freshId, spaceId = closing.spaceId, url = "lucent://newtab", title = "新标签页")
                st.copy(
                    tabs = remaining + fresh,
                    activeTabId = if (st.activeTabId == tabId) freshId else st.activeTabId,
                    spaces = st.spaces.map { if (it.id == closing.spaceId) it.copy(activeTabId = freshId) else it }
                )
            } else {
                val nextActive = if (st.activeTabId == tabId) sameSpace.last().id else st.activeTabId
                st.copy(
                    tabs = remaining,
                    activeTabId = nextActive,
                    spaces = st.spaces.map {
                        if (it.id == closing.spaceId && it.activeTabId == tabId) it.copy(activeTabId = sameSpace.last().id) else it
                    }
                )
            }
        }
        schedulePersist()
    }

    fun createSpace(name: String): String {
        val sid = "space-${spaceSeq++}"
        val tid = "tab-${tabSeq++}"
        val sp = BrowserSpace(id = sid, name = name.trim().ifBlank { "空间 ${spaceSeq - 1}" }, customName = true, activeTabId = tid)
        val tb = BrowserTab(id = tid, spaceId = sid, url = "lucent://newtab", title = "新标签页")
        _uiState.update { st ->
            st.copy(
                spaces = st.spaces + sp,
                tabs = st.tabs + tb,
                activeSpaceId = sid,
                activeTabId = tid
            )
        }
        schedulePersist()
        return sid
    }

    fun switchSpace(spaceId: String) {
        val sp = _uiState.value.spaces.firstOrNull { it.id == spaceId } ?: return
        val targetTab = sp.activeTabId?.takeIf { id -> _uiState.value.tabs.any { it.id == id && it.spaceId == spaceId } }
            ?: _uiState.value.tabs.firstOrNull { it.spaceId == spaceId }?.id
            ?: createTab("lucent://newtab", activate = true, spaceId = spaceId)
        switchTab(targetTab)
    }

    fun deleteSpace(spaceId: String) {
        val st = _uiState.value
        if (st.spaces.size <= 1) {
            showToast("至少保留一个空间")
            return
        }
        val toDrop = st.tabs.filter { it.spaceId == spaceId }
        toDrop.forEach { webViewPool.destroyTab(it.id) }
        val nextSpaces = st.spaces.filterNot { it.id == spaceId }
        val nextTabs = st.tabs.filterNot { it.spaceId == spaceId }
        val nextActiveSpace = if (st.activeSpaceId == spaceId) nextSpaces.first() else st.spaces.first { it.id == st.activeSpaceId }
        val nextActiveTab = nextActiveSpace.activeTabId?.takeIf { id -> nextTabs.any { it.id == id } }
            ?: nextTabs.firstOrNull { it.spaceId == nextActiveSpace.id }?.id
        _uiState.update {
            it.copy(
                spaces = nextSpaces,
                tabs = nextTabs,
                activeSpaceId = nextActiveSpace.id,
                activeTabId = nextActiveTab
            )
        }
        schedulePersist()
    }

    fun createGroupForTab(tabId: String, name: String, color: String = "blue") {
        val gid = "group-${groupSeq++}"
        val grp = BrowserTabGroup(id = gid, name = name.trim().ifBlank { "分组 $groupSeq" }, color = color, collapsed = false)
        _uiState.update { st ->
            st.copy(
                tabGroups = st.tabGroups + grp,
                tabs = st.tabs.map { if (it.id == tabId) it.copy(groupId = gid) else it }
            )
        }
        schedulePersist()
    }

    fun assignTabToGroup(tabId: String, groupId: String?) {
        mutateTab(tabId) { it.copy(groupId = groupId) }
        schedulePersist()
    }

    fun toggleGroupCollapsed(groupId: String) {
        _uiState.update { st ->
            st.copy(tabGroups = st.tabGroups.map { if (it.id == groupId) it.copy(collapsed = !it.collapsed) else it })
        }
        schedulePersist()
    }

    fun hibernateBackgroundTabs() {
        val activeId = _uiState.value.activeTabId
        var count = 0
        _uiState.value.tabs.forEach { t ->
            if (t.id != activeId && !t.isNewTab && webViewPool.getIfAlive(t.id) != null) {
                webViewPool.destroyTab(t.id)
                count++
            }
        }
        _uiState.update { st ->
            st.copy(tabs = st.tabs.map { if (it.id != activeId && !it.isNewTab) it.copy(isHibernated = true) else it })
        }
        showToast(if (count > 0) "已休眠 $count 个后台标签页释放内存" else "所有后台标签页已处于休眠态")
    }

    fun goBack(): Boolean {
        val tab = _uiState.value.activeTab ?: return false
        val wv = webViewPool.getIfAlive(tab.id) ?: return false
        if (wv.canGoBack()) {
            wv.goBack()
            return true
        }
        return false
    }

    fun goForward() {
        val tab = _uiState.value.activeTab ?: return
        webViewPool.getIfAlive(tab.id)?.takeIf { it.canGoForward() }?.goForward()
    }

    fun reloadOrStop() {
        val tab = _uiState.value.activeTab ?: return
        val wv = webViewPool.getIfAlive(tab.id) ?: return
        if (tab.isLoading) wv.stopLoading() else wv.reload()
    }

    fun toggleDesktopMode() {
        val tab = _uiState.value.activeTab ?: return
        val next = !tab.desktopMode
        mutateTab(tab.id) { it.copy(desktopMode = next) }
        webViewPool.setDesktopMode(tab.id, next)
        showToast(if (next) "已切换为桌面版网页" else "已切回移动版网页")
    }

    fun findInPage(query: String) {
        val tab = _uiState.value.activeTab ?: return
        val wv = webViewPool.getIfAlive(tab.id) ?: return
        if (query.isBlank()) wv.clearMatches() else wv.findAllAsync(query)
    }

    fun findNext(forward: Boolean) {
        val tab = _uiState.value.activeTab ?: return
        webViewPool.getIfAlive(tab.id)?.findNext(forward)
    }

    // ==================== Bookmarks & Settings ====================

    private fun advanceCounters(initialSession: PersistedSession) {
        // Advance sequence counters beyond loaded IDs
        initialSession.spaces.forEach { s ->
            Regex("(\\d+)$").find(s.id)?.groupValues?.get(1)?.toIntOrNull()?.let { n ->
                if (n >= spaceSeq) spaceSeq = n + 1
            }
        }
        initialSession.tabGroups.forEach { g ->
            Regex("(\\d+)$").find(g.id)?.groupValues?.get(1)?.toIntOrNull()?.let { n ->
                if (n >= groupSeq) groupSeq = n + 1
            }
        }
        initialSession.tabs.forEach { t ->
            Regex("(\\d+)$").find(t.id)?.groupValues?.get(1)?.toIntOrNull()?.let { n ->
                if (n >= tabSeq) tabSeq = n + 1
            }
        }
    }

    fun toggleBookmarkActive() {
        val tab = _uiState.value.activeTab ?: return
        if (tab.isNewTab) {
            showToast("请先打开一个网页再收藏")
            return
        }
        val exists = _uiState.value.bookmarks.any { it.url == tab.url }
        val next = if (exists) {
            val removed = _uiState.value.bookmarks.filter { it.url == tab.url }
            if (!updateConfig { cfg ->
                cfg.copy(bookmarkDeletions = cfg.bookmarkDeletions + removed.associate { it.id to System.currentTimeMillis() })
            }) return
            _uiState.value.bookmarks.filterNot { it.url == tab.url }
        } else {
            listOf(
                BookmarkEntry(
                    id = "bm-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(4)}",
                    url = tab.url,
                    title = tab.title.ifBlank { tab.url },
                    folder = "手机收藏"
                )
            ) + _uiState.value.bookmarks
        }
        if (!store.saveBookmarks(next)) return showToast("书签保存失败")
        _uiState.update { it.copy(bookmarks = next) }
        showToast(if (exists) "已取消收藏" else "已加入书签")
    }

    fun removeBookmark(id: String) {
        if (!updateConfig { it.copy(bookmarkDeletions = it.bookmarkDeletions + (id to System.currentTimeMillis())) }) return
        val next = _uiState.value.bookmarks.filterNot { it.id == id }
        if (!store.saveBookmarks(next)) return showToast("书签保存失败")
        _uiState.update { it.copy(bookmarks = next) }
    }

    fun updateConfig(transform: (MobileAppConfig) -> MobileAppConfig): Boolean {
        val previous = _uiState.value.config
        val next = transform(previous)
        if (!store.saveConfig(next)) {
            showToast(store.failure ?: "设置保存失败")
            return false
        }
        webViewPool.adBlockEnabled = next.adBlockEnabled
        _uiState.update { it.copy(config = next) }
        if (previous.githubToken != next.githubToken || previous.syncPassphrase != next.syncPassphrase ||
            previous.autoReceiveHandoff != next.autoReceiveHandoff) startHandoffPollerIfReady()
        return true
    }

    fun updateAiConfig(nextAi: AiConfig) {
        if (updateConfig { it.copy(ai = nextAi) }) showToast("AI 配置已保存")
    }

    // ==================== GitHub OAuth Device Flow, E2EE Sync & Silent Handoff ====================

    fun startGithubDeviceLogin(clientId: String) {
        val cleanId = clientId.trim()
        if (cleanId.isBlank()) {
            showToast("请先填入 GitHub OAuth App 的 Client ID，或使用 Token 快速登录")
            return
        }
        updateConfig { it.copy(githubOAuthClientId = cleanId) }
        loginJob?.cancel()
        deviceAuthJob?.cancel()
        deviceAuthJob = viewModelScope.launch {
            try {
                val resp = syncEngine.requestDeviceCode(cleanId)
                copyText("GitHub 授权码", resp.userCode)
                _uiState.update {
                    it.copy(
                        authState = GithubDeviceAuthState(
                            status = "pending",
                            userCode = resp.userCode,
                            verificationUri = resp.verificationUri,
                            expiresAt = System.currentTimeMillis() + resp.expiresInSec * 1000L
                        )
                    )
                }
                createTab(resp.verificationUri, activate = true)

                var intervalSec = resp.intervalSec
                val deadline = System.currentTimeMillis() + resp.expiresInSec * 1000L
                while (isActive && System.currentTimeMillis() < deadline) {
                    delay(intervalSec * 1000L)
                    when (val poll = syncEngine.pollDeviceAccessToken(cleanId, resp.deviceCode, intervalSec)) {
                        is DeviceTokenPollResult.Authorized -> {
                            completeGithubSignIn(poll.accessToken, null)
                            if (!isActive || _uiState.value.config.githubToken != poll.accessToken) return@launch
                            _uiState.update { it.copy(authState = GithubDeviceAuthState(status = "authorized")) }
                            return@launch
                        }
                        is DeviceTokenPollResult.Pending -> Unit
                        is DeviceTokenPollResult.SlowDown -> intervalSec = poll.nextIntervalSec
                        is DeviceTokenPollResult.Expired -> {
                            _uiState.update {
                                it.copy(authState = GithubDeviceAuthState(status = "expired", error = "授权码已过期，请重新获取"))
                            }
                            return@launch
                        }
                        is DeviceTokenPollResult.Failed -> {
                            _uiState.update {
                                it.copy(authState = GithubDeviceAuthState(status = "error", error = poll.message))
                            }
                            return@launch
                        }
                    }
                }
            } catch (e: Exception) {
                if (!isActive) return@launch
                _uiState.update {
                    it.copy(authState = GithubDeviceAuthState(status = "error", error = e.message ?: "启动失败"))
                }
                showToast(e.message ?: "GitHub 设备流登录失败")
            }
        }
    }

    fun cancelGithubDeviceLogin() {
        deviceAuthJob?.cancel()
        _uiState.update { it.copy(authState = GithubDeviceAuthState(status = "idle")) }
    }

    fun loginWithGithubToken(token: String, customRepo: String?) {
        if (token.isBlank()) {
            showToast("请粘贴 GitHub Token")
            return
        }
        loginJob?.cancel()
        deviceAuthJob?.cancel()
        loginJob = viewModelScope.launch {
            completeGithubSignIn(token.trim(), customRepo?.trim())
        }
    }

    private suspend fun completeGithubSignIn(token: String, customRepo: String?) {
        val generation = accountGeneration.current
        _uiState.update { it.copy(isSyncing = true) }
        try {
            val profile = syncEngine.fetchUserProfile(token)
            val repo = syncEngine.ensurePrivateSyncRepo(token, profile.login, customRepo)
            if (!accountGeneration.accepts(generation)) return
            val previous = _uiState.value.config.githubUser
            if (previous != null && previous.id != profile.id && !clearAccount()) return
            val restored = if (previous?.id != profile.id) store.loadProfile(profile.id) else null
            handoffEtag = null
            if (!updateConfig {
                it.copy(
                    githubToken = token,
                    githubUser = profile,
                    githubRepo = repo,
                    bookmarkDeletions = restored?.deleted ?: it.bookmarkDeletions,
                    lastSyncStatus = "已登录 @${profile.login}",
                    lastSyncError = null
                )
            }) return
            if (restored != null) {
                val session = restored.session
                check(store.saveBookmarks(restored.bookmarks) && store.saveSession(session)) { "恢复本地资料失败" }
                _uiState.update { state -> state.copy(bookmarks = restored.bookmarks,
                    tabs = session.tabs.map { it.copy(isHibernated = !it.isNewTab && it.id != session.activeTabId) },
                    spaces = session.spaces, tabGroups = session.tabGroups,
                    activeSpaceId = session.activeSpaceId, activeTabId = session.activeTabId) }
                advanceCounters(session)
            }
            showToast("已登录 GitHub (@${profile.login})，私库 $repo 已就绪")
            if (_uiState.value.config.syncPassphrase.trim().length >= 4) {
                syncNow(silent = false)
            }
        } catch (e: Exception) {
            if (!accountGeneration.accepts(generation) || e is kotlinx.coroutines.CancellationException) return
            updateConfig { it.copy(lastSyncError = e.message) }
            showToast(e.message ?: "GitHub 登录失败")
        } finally {
            if (syncJob?.isActive != true) _uiState.update { it.copy(isSyncing = false) }
        }
    }

    private fun clearAccount(): Boolean {
        val old = _uiState.value.config
        val id = old.githubUser?.id
        if (id != null && !store.saveProfile(id, LocalStore.LocalProfile(
                _uiState.value.bookmarks, old.bookmarkDeletions, buildPersistedSession()
            ))) {
            showToast("无法保存本地资料，账号切换已取消")
            return false
        }
        accountGeneration.invalidate()
        syncJob?.cancel()
        handoffPollJob?.cancel()
        persistJob?.cancel()
        receipts = emptySet()
        handoffEtag = null
        webViewPool.destroyAll()
        android.webkit.CookieManager.getInstance().removeAllCookies(null)
        android.webkit.WebStorage.getInstance().deleteAllData()
        store.clearAccount()
        val cfg = MobileAppConfig(deviceId = old.deviceId, deviceName = old.deviceName,
            themeId = old.themeId, searchEngineId = old.searchEngineId, ai = old.ai,
            githubOAuthClientId = old.githubOAuthClientId, lastSyncStatus = "已退出登录")
        val tab = BrowserTab(id = "tab-1", spaceId = "space-1", url = "lucent://newtab", title = "新标签页")
        val space = BrowserSpace(id = tab.spaceId, name = "Space", customName = false, activeTabId = tab.id)
        _uiState.value = BrowserUiState(config = cfg, activeTabId = tab.id, spaces = listOf(space), tabs = listOf(tab))
        val saved = store.saveConfig(cfg) && store.saveBookmarks(emptyList())
        persistSessionNow()
        return saved
    }

    fun logoutGithub() {
        deviceAuthJob?.cancel()
        loginJob?.cancel()
        if (clearAccount()) showToast(store.failure ?: "已退出 GitHub 同步账号")
    }

    fun syncNow(silent: Boolean = false) {
        val cfg = _uiState.value.config
        if (cfg.githubToken.isBlank() || cfg.githubRepo.isBlank()) {
            if (!silent) showToast("请先登录 GitHub 账号")
            return
        }
        if (cfg.syncPassphrase.trim().length < 4) {
            if (!silent) showToast("请先填写与电脑端一致的端到端加密口令（至少 4 位）")
            return
        }
        if (syncJob?.isActive == true) return
        val generation = accountGeneration.current
        syncJob = viewModelScope.launch {
            _uiState.update { it.copy(isSyncing = true) }
            try {
                val pass = cfg.syncPassphrase.trim()
                // 1. Sync bookmarks & decrypt PC password vault
                val before = _uiState.value.bookmarks
                var marks = cfg.bookmarkDeletions
                val (mergedBm, passwords) = syncEngine.syncBookmarksAndPasswords(
                    token = cfg.githubToken,
                    repo = cfg.githubRepo,
                    passphrase = pass,
                    deviceName = cfg.deviceName,
                    localBookmarks = before, deleted = marks,
                    onDeleted = { marks = it }
                )
                if (!accountGeneration.accepts(generation) || !isActive) return@launch
                check(before == _uiState.value.bookmarks) { "书签已变更，请重新同步" }
                check(store.saveBookmarks(mergedBm) && store.saveSyncedPasswords(passwords)) { "同步数据保存失败" }
                check(updateConfig { it.copy(bookmarkDeletions = marks) }) { "保存删除记录失败" }
                _uiState.update { it.copy(bookmarks = mergedBm, syncedPasswords = passwords) }

                // 2. Upload this phone's live spaces / groups / tabs snapshot
                val mySnap = buildMyDeviceSnapshot()
                syncEngine.pushDeviceSnapshot(cfg.githubToken, cfg.githubRepo, pass, mySnap)

                // 3. Refresh all devices (Windows / macOS / Android)
                val devices = syncEngine.fetchAllDevices(cfg.githubToken, cfg.githubRepo, pass, cfg.deviceId)
                if (!accountGeneration.accepts(generation)) return@launch
                _uiState.update { it.copy(devices = devices) }

                // 4. Immediately check incoming cross-device handoffs
                val received = checkHandoffInboxInternal(useEtag = false)

                if (!accountGeneration.accepts(generation)) return@launch
                val now = System.currentTimeMillis()
                if (!updateConfig {
                    it.copy(
                        lastSyncedAt = now,
                        lastSyncStatus = "同步成功 · ${devices.size} 台设备",
                        lastSyncError = null
                    )
                }) return@launch
                if (!silent) {
                    val extra = if (received > 0) " · 自动接收 $received 条推送" else ""
                    showToast("加密同步完成（书签 ${mergedBm.size} · 密码 ${passwords.size} · ${devices.size} 台设备$extra）")
                }
            } catch (e: Exception) {
                if (!accountGeneration.accepts(generation) || !isActive) return@launch
                val msg = if (e.message?.contains("HTTP 401") == true) {
                    "GitHub 授权失效，请重新登录"
                } else if (e is java.io.IOException) {
                    "网络不可用，恢复后将重新检测"
                } else if (e.message?.contains("Tag mismatch", true) == true || e is javax.crypto.AEADBadTagException) {
                    "解密失败：请核对手机与电脑的「端到端加密口令」是否完全一致"
                } else {
                    e.message ?: "同步失败"
                }
                updateConfig { it.copy(lastSyncStatus = "同步失败", lastSyncError = msg) }
                if (!silent) showToast(msg)
            } finally {
                if (accountGeneration.accepts(generation)) _uiState.update { it.copy(isSyncing = false) }
            }
        }
    }

    fun sendTabsToDevice(targetDeviceId: String, scope: String = "all", groupId: String? = null) {
        val cfg = _uiState.value.config
        val pass = cfg.syncPassphrase.trim()
        if (cfg.githubToken.isBlank() || cfg.githubRepo.isBlank() || pass.length < 4) {
            showToast("请先登录 GitHub 并填写端到端加密口令")
            return
        }
        val generation = accountGeneration.current
        viewModelScope.launch {
            try {
                val full = buildPersistedSession()
                val (label, slice) = when (scope) {
                    "tab" -> {
                        val t = full.tabs.firstOrNull { it.id == full.activeTabId } ?: full.tabs.firstOrNull()
                        val sp = full.spaces.firstOrNull { it.id == t?.spaceId } ?: full.spaces.firstOrNull()
                        val grp = full.tabGroups.firstOrNull { it.id == t?.groupId }
                        (t?.title?.take(22) ?: "当前网页") to PersistedSession(
                            activeSpaceId = sp?.id ?: full.activeSpaceId,
                            activeTabId = t?.id,
                            spaces = listOfNotNull(sp),
                            tabGroups = listOfNotNull(grp),
                            tabs = listOfNotNull(t)
                        )
                    }
                    "space" -> {
                        val sp = full.spaces.firstOrNull { it.id == full.activeSpaceId } ?: full.spaces.firstOrNull()
                        val tabs = full.tabs.filter { it.spaceId == sp?.id }
                        val gIds = tabs.mapNotNull { it.groupId }.toSet()
                        (sp?.name ?: "当前空间") to PersistedSession(
                            activeSpaceId = sp?.id ?: full.activeSpaceId,
                            activeTabId = sp?.activeTabId,
                            spaces = listOfNotNull(sp),
                            tabGroups = full.tabGroups.filter { gIds.contains(it.id) },
                            tabs = tabs
                        )
                    }
                    "group" -> {
                        val grp = full.tabGroups.firstOrNull { it.id == groupId }
                        val tabs = if (grp != null) full.tabs.filter { it.groupId == grp.id } else emptyList()
                        val spIds = tabs.map { it.spaceId }.toSet()
                        (grp?.name ?: "标签分组") to PersistedSession(
                            activeSpaceId = spIds.firstOrNull() ?: full.activeSpaceId,
                            activeTabId = tabs.firstOrNull()?.id,
                            spaces = full.spaces.filter { spIds.contains(it.id) }.ifEmpty { full.spaces.take(1) },
                            tabGroups = listOfNotNull(grp),
                            tabs = tabs
                        )
                    }
                    else -> "全部空间与标签" to full
                }

                if (slice.tabs.isEmpty()) {
                    showToast("没有可发送的标签页")
                    return@launch
                }

                val payload = syncEngine.sendHandoffToDevice(
                    token = cfg.githubToken,
                    repo = cfg.githubRepo,
                    passphrase = pass,
                    fromDeviceId = cfg.deviceId,
                    fromDeviceName = cfg.deviceName,
                    targetDeviceId = targetDeviceId,
                    scope = scope,
                    label = label,
                    session = slice
                )
                if (!accountGeneration.accepts(generation)) return@launch
                val peerName = _uiState.value.devices.firstOrNull { it.deviceId == targetDeviceId }?.deviceName ?: targetDeviceId
                val act = HandoffActivity(
                    id = payload.id,
                    direction = "sent",
                    peerDeviceName = peerName,
                    label = label,
                    tabCount = payload.tabCount,
                    groupCount = payload.groupCount,
                    spaceCount = payload.spaceCount
                )
                updateConfig { it.copy(recentHandoffs = (listOf(act) + it.recentHandoffs).take(30)) }
                showToast("已加密发送 ${payload.tabCount} 页（${payload.groupCount} 分组）到「$peerName」")
            } catch (e: Exception) {
                if (!accountGeneration.accepts(generation)) return@launch
                showToast("发送失败：${e.message}")
            }
        }
    }

    fun pullDeviceSession(device: SyncedDeviceSnapshot, groupId: String? = null, openUrlOnly: String? = null) {
        if (!openUrlOnly.isNullOrBlank()) {
            createTab(openUrlOnly, activate = true)
            showToast("已打开远端网页")
            return
        }
        val slice = if (groupId != null) {
            val grp = device.session.tabGroups.firstOrNull { it.id == groupId }
            val tabs = device.session.tabs.filter { it.groupId == groupId }
            val sp = device.session.spaces.firstOrNull { s -> tabs.any { it.spaceId == s.id } } ?: device.session.spaces.firstOrNull()
            PersistedSession(
                activeSpaceId = sp?.id ?: "space-1",
                activeTabId = tabs.firstOrNull()?.id,
                spaces = listOfNotNull(sp),
                tabGroups = listOfNotNull(grp),
                tabs = tabs
            )
        } else {
            device.session
        }
        val (spCnt, grpCnt, tabCnt) = importSyncedSessionAsNewSpaces(
            session = slice,
            sourceDeviceName = device.deviceName,
            silent = false
        )
        showToast("已从「${device.deviceName}」恢复 $tabCnt 个标签页（$grpCnt 分组 · $spCnt 空间）")
    }

    fun checkHandoffNow() {
        viewModelScope.launch {
            runCatching { checkHandoffInboxInternal(useEtag = false) }
                .onSuccess { if (it == 0) showToast("暂无新的跨设备推送") }
                .onFailure { showToast(it.message ?: "收件失败") }
        }
    }

    private fun startHandoffPollerIfReady() {
        handoffPollJob?.cancel()
        val cfg = _uiState.value.config
        if (!cfg.autoReceiveHandoff || cfg.githubToken.isBlank() || cfg.githubRepo.isBlank() || cfg.syncPassphrase.trim().length < 4) {
            return
        }
        handoffPollJob = viewModelScope.launch {
            delay(4_000)
            while (isActive) {
                if (_uiState.value.config.lastSyncError?.contains("网络不可用") == true) syncNow(silent = true)
                runCatching { checkHandoffInboxInternal(useEtag = true) }
                    .onFailure { if (isActive) updateConfig { cfg -> cfg.copy(lastSyncError = it.message) } }
                delay(15_000)
            }
        }
    }

    private suspend fun checkHandoffInboxInternal(useEtag: Boolean): Int {
        if (checkingInbox) return 0
        checkingInbox = true
        return try {
            receive(useEtag, accountGeneration.current)
        } finally {
            checkingInbox = false
        }
    }

    private suspend fun receive(useEtag: Boolean, generation: Long): Int {
        val cfg = _uiState.value.config
        val pass = cfg.syncPassphrase.trim()
        if (cfg.githubToken.isBlank() || cfg.githubRepo.isBlank() || pass.length < 4) return 0

        val (notModified, nextEtag, items) = syncEngine.pollIncomingHandoffs(
            token = cfg.githubToken,
            repo = cfg.githubRepo,
            passphrase = pass,
            myDeviceId = cfg.deviceId,
            lastEtag = if (useEtag) handoffEtag else null,
            consumedIds = cfg.consumedHandoffIds.toSet() + receipts
        )
        if (!accountGeneration.accepts(generation) || notModified) return 0
        handoffEtag = if (items.isEmpty()) nextEtag else null
        if (items.isEmpty()) return 0

        var received = 0
        for (item in items) {
            if (!accountGeneration.accepts(generation)) return received
            val payload = item.payload
            if (payload.id in receipts) continue
            val previousState = _uiState.value
            val (spCnt, grpCnt, tabCnt) = importSyncedSessionAsNewSpaces(
                session = payload.session,
                sourceDeviceName = payload.fromDeviceName,
                silent = true
            )
            check(tabCnt > 0) { "推送内容为空" }
            val next = receipts + payload.id
            if (!store.saveSession(buildPersistedSession().copy(receivedIds = next.toList()))) {
                _uiState.value = previousState
                error("收件会话保存失败")
            }
            receipts = next

            val act = HandoffActivity(
                id = payload.id,
                direction = "received",
                peerDeviceName = payload.fromDeviceName,
                label = payload.label,
                tabCount = tabCnt,
                groupCount = grpCnt,
                spaceCount = spCnt
            )
            updateConfig {
                it.copy(
                    consumedHandoffIds = (it.consumedHandoffIds + payload.id).takeLast(120),
                    recentHandoffs = (listOf(act) + it.recentHandoffs).take(30)
                )
            }
            check(payload.id in _uiState.value.config.consumedHandoffIds) { "收件记录保存失败" }
            syncEngine.deleteFile(
                cfg.githubToken,
                cfg.githubRepo,
                item.filePath,
                item.sha,
                "handoff(ack): received by ${cfg.deviceName}"
            )
            if (!accountGeneration.accepts(generation)) return received
            handoffEtag = null
            received++
            showToast("已自动静默接收来自「${payload.fromDeviceName}」的 $tabCnt 页（$grpCnt 分组）并新建 $spCnt 个空间")
        }
        return received
    }

    /**
     * Silently imports a synced session from PC/other devices into fresh remapped Space(s),
     * preserving every colored TabGroup (name, color, collapsed) and keeping all imported web tabs
     * hibernated at 0 MB RAM until tapped!
     */
    private fun importSyncedSessionAsNewSpaces(
        session: PersistedSession,
        sourceDeviceName: String,
        silent: Boolean
    ): Triple<Int, Int, Int> {
        val safeTabs = session.tabs.filter { t ->
            t.url.startsWith("http://", true) || t.url.startsWith("https://", true) || t.url.startsWith("lucent://", true)
        }
        if (safeTabs.isEmpty()) return Triple(0, 0, 0)

        val shortDev = sourceDeviceName.replace(Regex("\\s*\\([^)]+\\)\\s*$"), "").trim().take(16).ifBlank { "电脑" }
        val referencedGroupIds = safeTabs.mapNotNull { it.groupId }.toSet()
        val groupMap = HashMap<String, String>()
        val newGroups = mutableListOf<BrowserTabGroup>()
        for (pg in session.tabGroups) {
            if (!referencedGroupIds.contains(pg.id)) continue
            val newGid = "group-${groupSeq++}"
            groupMap[pg.id] = newGid
            newGroups.add(pg.copy(id = newGid))
        }

        val tabsByOldSpace = safeTabs.groupBy { it.spaceId }
        val incomingSpaces = session.spaces.filter { tabsByOldSpace.containsKey(it.id) }.ifEmpty {
            listOf(BrowserSpace(id = tabsByOldSpace.keys.first(), name = "Space"))
        }

        val spaceMap = HashMap<String, String>()
        val newSpaces = mutableListOf<BrowserSpace>()
        for (ps in incomingSpaces) {
            val newSid = "space-${spaceSeq++}"
            spaceMap[ps.id] = newSid
            val isGeneric = !ps.customName && (ps.name.isBlank() || ps.name == "Space")
            val displayName = if (isGeneric) "来自 $shortDev" else "${ps.name} · $shortDev"
            newSpaces.add(ps.copy(id = newSid, name = displayName.take(28), customName = true, activeTabId = null))
        }

        val fallbackSid = newSpaces.first().id
        val newTabs = safeTabs.map { pt ->
            val newTid = "tab-${tabSeq++}"
            val targetSid = spaceMap[pt.spaceId] ?: fallbackSid
            pt.copy(
                id = newTid,
                spaceId = targetSid,
                groupId = pt.groupId?.let { groupMap[it] },
                isHibernated = !pt.isNewTab
            )
        }

        val finalizedSpaces = newSpaces.map { sp ->
            val firstTab = newTabs.firstOrNull { it.spaceId == sp.id }?.id
            sp.copy(activeTabId = firstTab)
        }

        _uiState.update { st ->
            val nextActiveSpaceId = if (!silent) finalizedSpaces.first().id else st.activeSpaceId
            val nextActiveTabId = if (!silent) finalizedSpaces.first().activeTabId else st.activeTabId
            st.copy(
                spaces = st.spaces + finalizedSpaces,
                tabGroups = st.tabGroups + newGroups,
                tabs = st.tabs + newTabs.map { t ->
                    if (!silent && t.id == nextActiveTabId) t.copy(isHibernated = false) else t
                },
                activeSpaceId = nextActiveSpaceId,
                activeTabId = nextActiveTabId
            )
        }
        schedulePersist()
        return Triple(finalizedSpaces.size, newGroups.size, newTabs.size)
    }

    // ==================== AI Assistant & Bilingual Translation ====================

    fun setAiAttachPage(attach: Boolean) {
        _uiState.update { it.copy(aiAttachPage = attach) }
    }

    fun clearAiChat() {
        _uiState.update { it.copy(aiMessages = emptyList()) }
    }

    fun sendAiMessage(userText: String) {
        val clean = userText.trim()
        if (clean.isEmpty() || _uiState.value.isAiStreaming) return
        val tab = _uiState.value.activeTab
        val attach = _uiState.value.aiAttachPage && tab != null && !tab.isNewTab
        if (attach && tab != null) {
            val wv = webViewPool.getIfAlive(tab.id)
            if (wv != null) {
                wv.evaluateJavascript(AiClient.EXTRACT_PAGE_TEXT_JS) { raw ->
                    val pageContext = parseEvaluatedJsonString(raw)
                    launchAiStream(clean, pageContext)
                }
                return
            }
        }
        launchAiStream(clean, null)
    }

    fun summarizeActivePage() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            showToast("请先打开一个网页再使用 AI 总结")
            return
        }
        val wv = webViewPool.getIfAlive(tab.id)
        if (wv == null) {
            showToast("当前网页尚未加载完成")
            return
        }
        wv.evaluateJavascript(AiClient.EXTRACT_PAGE_TEXT_JS) { raw ->
            val pageContext = parseEvaluatedJsonString(raw)
            launchAiStream("请用清晰简洁的要点总结当前网页的核心内容、关键数据与行动建议。", pageContext)
        }
    }

    private fun launchAiStream(prompt: String, pageJsonContext: String?) {
        val userMsg = AiChatMessage("u-${System.currentTimeMillis()}", "user", prompt)
        val assistantId = "a-${System.currentTimeMillis() + 1}"
        val assistantMsg = AiChatMessage(assistantId, "assistant", "")
        _uiState.update {
            it.copy(
                aiMessages = it.aiMessages + userMsg + assistantMsg,
                isAiStreaming = true
            )
        }

        val systemPrompt = buildString {
            append("你是 Lucent 浏览器内置的手机端 AI 助手，请使用清晰、结构化的简体中文回答。")
            if (!pageJsonContext.isNullOrBlank()) {
                append("\n\n当前用户正在浏览的网页内容如下（JSON）：\n")
                append(pageJsonContext.take(7500))
            }
        }

        viewModelScope.launch {
            try {
                val historyWithoutPlaceholder = _uiState.value.aiMessages.dropLast(1)
                aiClient.streamChat(
                    config = _uiState.value.config.ai,
                    systemPrompt = systemPrompt,
                    history = historyWithoutPlaceholder
                ) { delta ->
                    _uiState.update { st ->
                        st.copy(aiMessages = st.aiMessages.map { m ->
                            if (m.id == assistantId) m.copy(content = m.content + delta) else m
                        })
                    }
                }
            } catch (e: Exception) {
                val errText = "请求失败：${e.message}"
                _uiState.update { st ->
                    st.copy(aiMessages = st.aiMessages.map { m ->
                        if (m.id == assistantId) m.copy(content = errText) else m
                    })
                }
            } finally {
                _uiState.update { it.copy(isAiStreaming = false) }
            }
        }
    }

    fun toggleBilingualTranslateActive() {
        val tab = _uiState.value.activeTab
        if (tab == null || tab.isNewTab) {
            showToast("请先打开一个网页再使用双语翻译")
            return
        }
        val wv = webViewPool.getIfAlive(tab.id) ?: return
        wv.evaluateJavascript(AiClient.COLLECT_TRANSLATABLE_JS) { raw ->
            val decoded = parseEvaluatedJsonString(raw) ?: return@evaluateJavascript
            val obj = runCatching { JsonParser.parseString(decoded).asJsonObject }.getOrNull() ?: return@evaluateJavascript
            if (obj.get("toggledOff")?.asBoolean == true) {
                mutateTab(tab.id) { it.copy(bilingualTranslated = false) }
                showToast("已关闭双语对照翻译")
                return@evaluateJavascript
            }
            val arr = obj.getAsJsonArray("items") ?: return@evaluateJavascript
            val ids = mutableListOf<String>()
            val texts = mutableListOf<String>()
            arr.forEach { el ->
                val item = el.asJsonObject
                ids.add(item.get("id").asString)
                texts.add(item.get("text").asString)
            }
            if (texts.isEmpty()) {
                showToast("当前页面未检测到可翻译的正文段落")
                return@evaluateJavascript
            }
            showToast("正在双语翻译 ${texts.size} 个段落...")
            viewModelScope.launch {
                try {
                    val translated = aiClient.translateBatch(_uiState.value.config.ai, texts)
                    val pairs = ids.zip(translated)
                    val injectJs = AiClient.buildInjectTranslationsJs(pairs)
                    webViewPool.getIfAlive(tab.id)?.evaluateJavascript(injectJs, null)
                    mutateTab(tab.id) { it.copy(bilingualTranslated = true) }
                    showToast("双语对照翻译完成")
                } catch (e: Exception) {
                    showToast("翻译失败：${e.message}")
                }
            }
        }
    }

    // ==================== Internal Helpers ====================

    private fun parseEvaluatedJsonString(raw: String?): String? {
        if (raw.isNullOrBlank() || raw == "null") return null
        return runCatching { JsonParser.parseString(raw).asString }.getOrNull() ?: raw
    }

    private fun mutateTab(tabId: String, transform: (BrowserTab) -> BrowserTab) {
        _uiState.update { st ->
            st.copy(tabs = st.tabs.map { if (it.id == tabId) transform(it) else it })
        }
    }

    private fun buildPersistedSession(): PersistedSession {
        val st = _uiState.value
        return PersistedSession(
            version = 1,
            savedAt = System.currentTimeMillis(),
            activeSpaceId = st.activeSpaceId,
            activeTabId = st.activeTabId,
            spaces = st.spaces,
            tabGroups = st.tabGroups,
            tabs = st.tabs
        )
    }

    private fun buildMyDeviceSnapshot(): SyncedDeviceSnapshot {
        val cfg = _uiState.value.config
        val sess = buildPersistedSession()
        return SyncedDeviceSnapshot(
            deviceId = cfg.deviceId,
            deviceName = cfg.deviceName,
            platform = "android",
            appVersion = BuildConfig.VERSION_NAME,
            updatedAt = System.currentTimeMillis(),
            spaceCount = sess.spaces.size,
            groupCount = sess.tabGroups.size,
            tabCount = sess.tabs.size,
            session = sess
        )
    }

    private fun schedulePersist() {
        persistJob?.cancel()
        persistJob = viewModelScope.launch {
            delay(450)
            persistSessionNow()
        }
    }

    fun persistSessionNow() {
        if (!store.saveSession(buildPersistedSession().copy(receivedIds = receipts.toList()))) {
            showToast(store.failure ?: "保存会话失败")
        }
    }
}
