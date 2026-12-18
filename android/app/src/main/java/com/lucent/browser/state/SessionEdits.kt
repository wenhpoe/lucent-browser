package com.lucent.browser.state

import com.lucent.browser.data.*
import java.util.UUID

val BrowserUiState.owner: Long get() = config.githubUser?.id ?: 0L
val BrowserUiState.peers get() = devices.filter { it.deviceId != config.deviceId }.sortedByDescending { it.updatedAt }

fun BrowserUiState.handoff(selection: SendSelection) = PersistedSession(
    activeSpaceId = activeSpaceId, activeTabId = activeTabId,
    spaces = spaces, tabs = tabs, tabGroups = tabGroups
).preview(selection)

private fun BrowserUiState.reconcile(next: List<BrowserTab>, selected: String?, space: String): BrowserUiState {
    val active = next.find { it.id == selected && it.spaceId == space }
        ?: next.lastOrNull { it.spaceId == space }
    val pages = next.groupBy { it.spaceId }
    return copy(
        tabs = next.map { if (it == active) it.copy(isHibernated = false) else it },
        activeTabId = active?.id, activeSpaceId = space,
        spaces = spaces.map { sp ->
            val rows = pages[sp.id].orEmpty()
            val id = if (sp.id == space) active?.id
                else rows.find { it.id == sp.activeTabId }?.id ?: rows.lastOrNull()?.id
            sp.copy(activeTabId = id, splitTabId = sp.splitTabId?.takeIf { split -> rows.any { it.id == split } })
        }
    )
}

fun BrowserUiState.close(tab: BrowserTab, placeholderId: String?): BrowserUiState {
    val index = tabs.indexOfFirst { it.id == tab.id }
    if (index == -1) return this
    val next = tabs.filterNot { it.id == tab.id }.toMutableList()
    if (placeholderId != null) next.add(BrowserTab(placeholderId, tab.spaceId, NEW_TAB, "新标签页"))
    val record = ClosedTab(tab.copy(isLoading = false, canGoBack = false, canGoForward = false,
        bilingualTranslated = false, progress = 0, blockedCount = 0), index, placeholderId)
    val closed = if (tab.isNewTab) closedTabs else listOf(record) + closedTabs.take(29)
    return reconcile(next, activeTabId, activeSpaceId).copy(closedTabs = closed)
}

fun BrowserUiState.restore(id: String): BrowserUiState {
    val removed = closedTabs.find { it.tab.id == id } ?: return this
    if (tabs.any { it.id == id }) return this
    val space = spaces.find { it.id == removed.tab.spaceId }?.id ?: activeSpaceId
    val next = tabs.filterNot { it.id == removed.placeholderId && it.isNewTab && !it.isPinned && it.groupId == null }
        .toMutableList()
    next.add(removed.index.coerceIn(0, next.size), removed.tab.copy(spaceId = space))
    return reconcile(next, id, space).copy(closedTabs = closedTabs - removed)
}

fun BrowserUiState.move(id: String, target: String): BrowserUiState {
    val tab = tabs.find { it.id == id } ?: return this
    if (target == tab.spaceId || spaces.none { it.id == target }) return this
    val next = tabs.map { if (it.id == id) it.copy(spaceId = target, groupId = null) else it }
    val current = if (id == activeTabId) target else activeSpaceId
    return reconcile(next, activeTabId, current)
}

fun BrowserUiState.groupSimilarTabs(): BrowserUiState {
    val sites = activeSpaceTabs.filter { !it.isNewTab && it.groupId == null }
        .groupBy { webHost(it.url) }.filter { it.key.isNotBlank() && it.value.size >= 2 }
    if (sites.isEmpty()) return this
    val colors = TabGroupColor.entries
    val groups = sites.keys.mapIndexed { i, host ->
        BrowserTabGroup("group-" + UUID.randomUUID(), host, colors[(tabGroups.size + i) % colors.size].id)
    }
    val assignments = groups.flatMap { group -> sites.getValue(group.name).map { it.id to group.id } }.toMap()
    return copy(tabGroups = tabGroups + groups, tabs = tabs.map { tab ->
        assignments[tab.id]?.let { tab.copy(groupId = it) } ?: tab
    })
}

/** Re-opening a device group adds new URLs without replacing local pages or their edits. */
fun BrowserUiState.importGroup(device: SyncedDeviceSnapshot, groupId: String): BrowserUiState {
    val remote = device.session.tabGroups.firstOrNull { it.id == groupId } ?: return this
    val rows = device.session.tabs.filter { it.groupId == groupId && it.url.isWebPage() }.distinctBy { it.url }
    if (rows.isEmpty()) return this
    val key = UUID.nameUUIDFromBytes((device.deviceId + "/" + groupId).toByteArray())
    val spaceId = "space-import-$key"
    val localGroup = "group-import-$key"
    val existing = spaces.find { it.id == spaceId }
    val local = tabs.filter { it.spaceId == spaceId }.associateBy { it.url }
    val added = rows.filterNot { it.url in local }.map { row ->
        BrowserTab("tab-" + UUID.randomUUID(), spaceId, row.url, row.label, favicon = row.favicon,
            groupId = localGroup, isPinned = row.isPinned, zoomFactor = row.zoomFactor, isHibernated = true)
    }
    val focus = added.firstOrNull()?.id ?: local.getValue(rows.first().url).id
    val space = BrowserSpace(spaceId, remote.name, customName = true, activeTabId = focus)
    val groups = if (tabGroups.any { it.id == localGroup }) tabGroups
        else tabGroups + remote.copy(id = localGroup, collapsed = false)
    return copy(spaces = if (existing == null) spaces + space else spaces, tabGroups = groups)
        .reconcile(tabs + added, focus, spaceId)
}

fun editBookmark(
    bookmarks: List<BookmarkEntry>, id: String?, title: String, url: String, folder: String
): List<BookmarkEntry>? {
    val address = url.trim()
    if (!address.isWebPage() || bookmarks.any { it.id != id && it.url == address }) return null
    val original = if (id != null) bookmarks.find { it.id == id } ?: return null
        else BookmarkEntry("bm-" + UUID.randomUUID(), address, title.trim())
    val edited = original.copy(title = title.trim().ifBlank { webHost(address) }, url = address,
        folder = folder.trim().ifEmpty { "默认收藏" }, updatedAt = System.currentTimeMillis())
    return if (id == null) listOf(edited) + bookmarks else bookmarks.map { if (it.id == id) edited else it }
}
