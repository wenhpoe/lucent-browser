package com.lucent.browser.data

import java.net.URI

const val NEW_TAB = "lucent://newtab"

fun webHost(url: String): String = runCatching {
    val uri = URI(url)
    if (uri.scheme?.lowercase() in listOf("http", "https") && uri.rawUserInfo == null) {
        uri.host.orEmpty().lowercase().removePrefix("www.")
    } else ""
}.getOrDefault("")

fun String.isWebPage() = webHost(this).isNotEmpty()

val BrowserSpace.displayName: String
    get() = if (!customName && name == "Space") "个人" else name

val BrowserTab.label: String
    get() = if (isNewTab) "新标签页" else title.ifBlank { webHost(url) }

data class Site(val title: String, val url: String)
data class Visit(val url: String, val title: String, val time: Long)
data class ClosedTab(val tab: BrowserTab, val index: Int, val placeholderId: String? = null)

val defaultLinks = listOf(
    Site("GitHub", "https://github.com/"), Site("哔哩哔哩", "https://www.bilibili.com/"),
    Site("知乎", "https://www.zhihu.com/"), Site("必应", "https://www.bing.com/")
)

enum class Tool(val label: String) {
    BOOKMARKS("书签"), HISTORY("历史"), AI("AI"), TABS("标签"),
    SYNC("同步"), DOWNLOADS("下载"), NEW("新标签"), SETTINGS("设置")
}

val defaultDock = listOf(Tool.BOOKMARKS, Tool.HISTORY, Tool.AI, Tool.TABS)

fun MobileAppConfig.dockTools(): List<Tool> = toolbar.mapNotNull { key ->
    Tool.entries.find { it.name == key }
}.distinct().takeIf { it.size == 4 } ?: defaultDock

fun List<Tool>.assignTool(slot: Int, tool: Tool): List<Tool> {
    if (slot !in indices) return this
    val other = indexOf(tool)
    return toMutableList().also { draft ->
        if (other >= 0) draft[other] = get(slot)
        draft[slot] = tool
    }
}

enum class Scope(val wire: String, val label: String) {
    PAGE("tab", "当前网页"), GROUP("group", "当前分组"), SPACE("space", "当前空间"), ALL("all", "全部空间")
}

data class SendSelection(val scope: Scope, val tabId: String?)

data class HandoffPreview(val label: String, val session: PersistedSession)

// The preview and encrypted payload must use the same selection, even for a background tab.
fun PersistedSession.preview(selection: SendSelection): HandoffPreview? {
    val anchor = tabs.find { it.id == selection.tabId }
    if (anchor == null && selection.scope != Scope.ALL) return null
    val group = tabGroups.find { it.id == anchor?.groupId }
    val spaceId = anchor?.spaceId ?: activeSpaceId
    val space = spaces.find { it.id == spaceId }
    val selected = tabs.filter { tab ->
        tab.url.isWebPage() && when (selection.scope) {
            Scope.PAGE -> tab.id == anchor?.id
            Scope.GROUP -> group != null && tab.groupId == group.id && tab.spaceId == spaceId
            Scope.SPACE -> tab.spaceId == spaceId
            Scope.ALL -> true
        }
    }
    if (selected.isEmpty()) return null
    val label = when (selection.scope) {
        Scope.PAGE -> selected.first().label.take(36)
        Scope.GROUP -> group?.name ?: return null
        Scope.SPACE -> space?.displayName ?: return null
        Scope.ALL -> "全部空间与标签"
    }
    val current = selected.find { it.id == anchor?.id } ?: selected.first()
    val bySpace = selected.groupBy { it.spaceId }
    val groupIds = selected.mapNotNull { it.groupId }.toSet()
    val subset = spaces.mapNotNull { sp ->
        val pages = bySpace[sp.id] ?: return@mapNotNull null
        val active = if (sp.id == current.spaceId) current.id
            else pages.find { it.id == sp.activeTabId }?.id ?: pages.first().id
        sp.copy(activeTabId = active, splitTabId = null)
    }
    return HandoffPreview(label, PersistedSession(
        activeSpaceId = current.spaceId, activeTabId = current.id, spaces = subset,
        tabGroups = tabGroups.filter { it.id in groupIds }, tabs = selected
    ))
}

data class Suggestion(val site: Site, val source: String, val tabId: String? = null)

fun suggestions(
    query: String, tabs: List<BrowserTab>, spaces: List<BrowserSpace>,
    bookmarks: List<BookmarkEntry>, visits: List<Visit>
): List<Suggestion> {
    val term = query.trim()
    val names = spaces.associate { it.id to it.displayName }
    val candidates = sequence {
        for (t in tabs.sortedByDescending { it.lastActiveAt }) {
            if (!t.isNewTab) yield(Suggestion(Site(t.label, t.url), "切换标签 · " + names[t.spaceId].orEmpty(), t.id))
        }
        for (b in bookmarks) yield(Suggestion(Site(b.title, b.url), "书签"))
        for (v in visits) yield(Suggestion(Site(v.title, v.url), "历史"))
    }
    return candidates.filter {
        it.site.title.contains(term, true) || it.site.url.contains(term, true) || it.source.contains(term, true)
    }.distinctBy { it.site.url }.take(6).toList()
}

fun List<Visit>.addVisit(visit: Visit): List<Visit> {
    if (!visit.url.isWebPage() || visit.url.length > 4096) return this
    return listOf(visit.copy(title = visit.title.take(280))) + filterNot { it.url == visit.url }.take(499)
}
