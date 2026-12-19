package com.lucent.browser

import com.google.gson.Gson
import com.lucent.browser.data.*
import com.lucent.browser.state.*
import org.junit.Assert.*
import org.junit.Test

class MobileBrowsingTest {
    private val a = BrowserTab("a", "personal", "https://docs.example.com/start", "Start", groupId = "docs")
    private val b = a.copy(id = "b", url = "https://docs.example.com/end", title = "End")
    private val c = a.copy(id = "c", groupId = null, url = "https://example.org", title = "Example")
    private val work = b.copy(id = "d", spaceId = "work", groupId = "tasks", isHibernated = true)
    private val spaces = listOf(BrowserSpace("personal", "个人", activeTabId = a.id),
        BrowserSpace("work", "工作", activeTabId = work.id))
    private val state = BrowserUiState(spaces = spaces, activeSpaceId = a.spaceId, activeTabId = a.id,
        tabGroups = listOf(BrowserTabGroup("docs", "文档"), BrowserTabGroup("tasks", "工作任务")),
        tabs = listOf(a, b, c, work, c.copy(id = "home", url = NEW_TAB)))

    @Test fun onlyManualReceiveMayImportWhileAutomaticReceptionIsDisabled() {
        for (trigger in InboxTrigger.entries) {
            assertTrue(trigger.allowed(true))
            assertEquals(trigger == InboxTrigger.MANUAL, trigger.allowed(false))
        }
    }

    @Test fun sendPreviewUsesChosenTabAcrossSpacesAndNeverSendsInternalPages() {
        val page = state.handoff(SendSelection(Scope.PAGE, work.id))!!.session
        assertEquals(listOf(work), page.tabs)
        assertEquals(listOf("tasks"), page.tabGroups.map { it.id })
        assertEquals(work.id, page.activeTabId)
        assertEquals(work.id, page.spaces.single().activeTabId)
        assertEquals(work.spaceId, page.activeSpaceId)
        assertEquals(listOf(a, b), state.handoff(SendSelection(Scope.GROUP, b.id))!!.session.tabs)
        assertEquals(listOf(a, b, c), state.handoff(SendSelection(Scope.SPACE, a.id))!!.session.tabs)
        assertEquals(4, state.handoff(SendSelection(Scope.ALL, a.id))!!.session.tabs.size)
        assertNull(state.handoff(SendSelection(Scope.PAGE, "home")))
        assertNull(state.handoff(SendSelection(Scope.PAGE, "closed")))
        assertNull(state.handoff(SendSelection(Scope.GROUP, c.id)))
        assertNull(state.handoff(SendSelection(Scope.SPACE, "closed")))
    }

    @Test fun closingBackgroundSpaceKeepsFocusAndUndoOnlyReplacesUntouchedPlaceholder() {
        val closed = state.close(work, "placeholder")
        assertEquals(a.id, closed.activeTabId)
        assertEquals("placeholder", closed.spaces.last().activeTabId)
        val restored = closed.restore(work.id)
        assertEquals(work.id, restored.activeTabId)
        assertFalse(restored.activeTab!!.isHibernated)
        assertEquals(state.tabs.map { it.id }, restored.tabs.map { it.id })
        assertEquals(restored, restored.restore(work.id))
        val used = closed.tabs.last().copy(url = "https://example.net")
        val reused = closed.copy(tabs = closed.tabs.dropLast(1) + used).restore(work.id)
        assertTrue(used in reused.tabs)
    }

    @Test fun closeCurrentAndRestorePreservesGroupOrderAndDiscardsDeadWebViewFlags() {
        val closing = a.copy(isLoading = true, canGoBack = true, bilingualTranslated = true, progress = 45)
        val closed = state.copy(tabs = listOf(closing, b, c, work)).close(closing, null)
        assertEquals(c.id, closed.activeTabId)
        assertEquals(c.id, closed.activeSpace!!.activeTabId)
        val restored = closed.restore(a.id)
        assertEquals(a, restored.activeTab)
        assertEquals(a, restored.tabs.first())
    }

    @Test fun moveDropsOldGroupAndUpdatesBothActivePointers() {
        val moved = state.move(a.id, work.spaceId)
        assertEquals(work.spaceId, moved.activeSpaceId)
        assertNull(moved.activeTab!!.groupId)
        assertEquals(a.id, moved.activeSpace!!.activeTabId)
        assertNotEquals(a.id, moved.spaces.first().activeTabId)
        assertEquals(state, state.move(a.id, "missing"))
    }

    @Test fun groupingLimitsItselfToSameSiteInActiveSpaceAndSkipsAssignedTabs() {
        val original = state.copy(tabs = listOf(a.copy(groupId = null), b.copy(groupId = null), c, work))
        val grouped = original.groupSimilarTabs()
        assertNotNull(grouped.tabs.first().groupId)
        assertEquals(grouped.tabs[0].groupId, grouped.tabs[1].groupId)
        assertNull(grouped.tabs[2].groupId)
        assertEquals(work, grouped.tabs.last())
        assertEquals(grouped, grouped.groupSimilarTabs())
    }

    @Test fun openingSameDeviceGroupTwicePreservesLocalEditsAndOnlyAddsNewUrls() {
        val remote = PersistedSession(tabs = listOf(a, b, c), tabGroups = state.tabGroups)
        val peer = SyncedDeviceSnapshot("laptop", "工作室电脑", session = remote)
        val imported = state.importGroup(peer, "docs")
        assertEquals(2, imported.activeSpaceTabs.size)
        assertEquals(3, imported.spaces.size)
        val edited = imported.copy(tabs = imported.tabs.map { if (it.id == imported.activeTabId) it.copy(isPinned = true) else it })
        val extra = a.copy(id = "extra", url = "https://docs.example.com/extra")
        val other = peer.copy(session = remote.copy(tabs = remote.tabs + extra + a))
        val merged = edited.importGroup(other, "docs").importGroup(other, "docs")
        assertEquals(3, merged.spaces.size)
        assertEquals(3, merged.activeSpaceTabs.size)
        assertTrue(merged.activeSpaceTabs.first().isPinned)
        assertEquals(state.tabs, merged.tabs.take(state.tabs.size))
        assertEquals(merged.tabs.size, merged.tabs.distinctBy { it.id }.size)
    }

    @Test fun historyIsBoundedUniqueAndRejectsNonWebPages() {
        val original = (0..499).map { Visit("https://example.org/" + it, "Doc", it.toLong()) }
        val first = Visit(a.url, a.label, 1001)
        val added = original.addVisit(first).addVisit(first.copy(time = 2000))
        assertEquals(500, added.size)
        assertEquals(2000L, added.first().time)
        assertEquals(1, added.count { it.url == a.url })
        assertFalse(original.last() in added)
        for (url in listOf(NEW_TAB, "", "file:///tmp/test", "https://", "http://name@example.org")) {
            assertEquals(added, added.addVisit(first.copy(url = url)))
        }
    }

    @Test fun clearingHistoryReplacesSavedRowsAndLeavesOtherProfilesIntact() {
        val storage = org.junit.rules.TemporaryFolder()
        storage.create()
        try {
            val dir = storage.root
            val rows = listOf(Visit(a.url, a.title, 123))
            VisitFile(dir, 0).save(rows)
            VisitFile(dir, 42).save(rows)
            assertEquals(rows, VisitFile(dir, 0).read())
            VisitFile(dir, 0).save(emptyList())
            assertTrue(VisitFile(dir, 0).read().isEmpty())
            assertEquals(rows, VisitFile(dir, 42).read())
            assertFalse(dir.listFiles().orEmpty().any { it.extension == "new" })
        } finally {
            storage.delete()
        }
    }

    @Test fun suggestionsPreferLiveTabsThenBookmarksAndRemoveRepeatedUrls() {
        val marks = listOf(BookmarkEntry("bm1", a.url, "Start"), BookmarkEntry("bm2", c.url, "Start"))
        val history = listOf(Visit(a.url, "Start", 1), Visit(c.url, "Start", 2), Visit(b.url, "Start", 3))
        val found = suggestions("  start  ", listOf(a), spaces, marks, history)
        assertEquals(listOf(a.url, c.url, b.url), found.map { it.site.url })
        assertEquals(a.id, found.first().tabId)
        assertEquals("书签", found[1].source)
        assertEquals("历史", found.last().source)
    }

    @Test fun bookmarkEditsKeepIdsAndRejectDuplicateAndInvalidAddresses() {
        val marks = listOf(BookmarkEntry("bm1", a.url, "Start"), BookmarkEntry("bm2", c.url, "Example"))
        assertNull(editBookmark(marks, "bm1", "A", c.url, ""))
        assertNull(editBookmark(marks, null, "A", NEW_TAB, ""))
        val changed = editBookmark(marks, "bm1", "  Finish ", b.url, " DOCS ")!!.first()
        assertEquals("bm1", changed.id)
        assertEquals("Finish", changed.title)
        assertEquals("DOCS", changed.folder)
        assertEquals(marks.first().createdAt, changed.createdAt)
        assertNotNull(changed.updatedAt)
    }

    @Test fun originalConfigGetsNewDefaultsAndDockAssignmentsSwapOrReplace() {
        val old = Gson().fromJson("""{"themeId":"graphite","deviceName":"phone"}""", MobileAppConfig::class.java)
        assertEquals("graphite", old.themeId)
        assertEquals(defaultLinks, old.shortcuts)
        assertEquals(defaultDock, old.dockTools())
        assertTrue(old.saveHistory)
        assertEquals(defaultDock, old.copy(toolbar = listOf("BAD", "AI", "AI")).dockTools())
        val changed = old.dockTools().assignTool(1, Tool.AI).assignTool(2, Tool.SYNC)
        assertEquals(listOf(Tool.BOOKMARKS, Tool.AI, Tool.SYNC, Tool.TABS), changed)
        assertEquals(changed, changed.assignTool(-1, Tool.NEW))
    }
}
