package com.lucent.browser.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.data.*
import com.lucent.browser.state.*
import com.lucent.browser.update.UpdateSession

enum class Page { BROWSER, SEARCH, READER, TABS, LIBRARY, DEVICES, ACCOUNT, SETTINGS, ABOUT }
enum class Sheet {
    TOOLS, AI, MODEL, SITES, ENGINE, BOOKMARK, CLEAR, TAB, GROUP, MOVE, MANAGE,
    NEW_SPACE, DELETE_SPACE, SEND, DOCK, SECURITY, SHARE, PDF, UPDATE
}
enum class Shelf(val label: String) { BOOKS("书签"), HISTORY("历史"), FILES("下载"), CLOSED("最近关闭") }

val LocalBrowser = compositionLocalOf<BrowserUiState> { error("Missing browser state") }
val LocalNav = staticCompositionLocalOf<BrowserNav> { error("Missing browser navigation") }
val browser: BrowserUiState @Composable get() = LocalBrowser.current
val nav: BrowserNav @Composable get() = LocalNav.current

class BrowserNav internal constructor(val vm: BrowserViewModel, internal val updates: UpdateSession) {
    private val stack = mutableStateListOf(Page.BROWSER)
    val page get() = stack.last()
    var modal by mutableStateOf<Sheet?>(null)
    var shelf by mutableStateOf(Shelf.BOOKS)
    var query by mutableStateOf("")
    var ask by mutableStateOf(false)
    var find by mutableStateOf(false)
    var tabId by mutableStateOf<String?>(null)
    var mark by mutableStateOf<BookmarkEntry?>(null)
    var draftSite by mutableStateOf<Site?>(null)
    var scope by mutableStateOf(Scope.PAGE)
    var draftPrompt by mutableStateOf("")
    private var returnSheet: Sheet? = null

    fun open(target: Page) {
        dismiss()
        if (page == Page.BROWSER) capture()
        if (find) closeFind()
        if (page != target) stack.add(target)
    }

    fun capture() {
        val tab = vm.uiState.value.activeTab ?: return
        vm.webViewPool.getIfAlive(tab.id)?.let { vm.webViewPool.images.capture(tab.id, it) }
    }

    fun closeFind() {
        find = false
        vm.findInPage("")
    }

    fun show(sheet: Sheet, nested: Boolean = false) {
        returnSheet = if (nested) modal else null
        modal = sheet
    }

    fun dismiss() {
        modal = null
        returnSheet = null
    }

    fun back() {
        when {
            modal != null -> {
                if (modal == Sheet.UPDATE) updates.postpone()
                modal = returnSheet
                returnSheet = null
            }
            find -> closeFind()
            stack.size > 1 -> stack.removeAt(stack.lastIndex)
            !vm.goBack() -> vm.navigateActive(NEW_TAB)
        }
    }

    fun browse() {
        dismiss()
        if (find) closeFind()
        if (stack.size > 1) stack.subList(1, stack.size).clear()
    }

    fun openUrl(url: String) {
        if (!url.isWebPage()) return vm.showToast("该地址无法打开")
        val state = vm.uiState.value
        val existing = state.activeSpaceTabs.find { it.url == url }
        when {
            existing != null -> vm.switchTab(existing.id)
            state.activeTab?.isNewTab == true -> vm.navigateActive(url)
            else -> vm.createTab(url)
        }
        browse()
    }

    fun search(text: String = "", ai: Boolean = false) {
        query = text
        ask = ai
        open(Page.SEARCH)
    }

    fun library(target: Shelf) {
        shelf = target
        open(Page.LIBRARY)
    }

    fun send(scope: Scope, id: String? = vm.uiState.value.activeTabId) {
        this.scope = scope
        tabId = id
        show(Sheet.SEND)
    }

    fun bookmark(entry: BookmarkEntry?, site: Site? = null) {
        mark = entry
        draftSite = site
        show(Sheet.BOOKMARK)
    }

    fun newTab() {
        vm.createTab()
        browse()
        search()
    }

    fun run(tool: Tool) {
        when (tool) {
            Tool.AI -> show(Sheet.AI)
            Tool.TABS -> open(Page.TABS)
            Tool.SYNC -> open(Page.DEVICES)
            Tool.BOOKMARKS -> library(Shelf.BOOKS)
            Tool.HISTORY -> library(Shelf.HISTORY)
            Tool.DOWNLOADS -> library(Shelf.FILES)
            Tool.SETTINGS -> open(Page.SETTINGS)
            Tool.NEW -> newTab()
        }
    }
}
