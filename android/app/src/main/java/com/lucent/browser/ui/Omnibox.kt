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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction

val Tool.glyph get() = when (this) {
    Tool.BOOKMARKS -> G.BOOKMARK
    Tool.HISTORY -> G.HISTORY
    Tool.AI -> G.SPARKLES
    Tool.TABS -> G.SQUARE_STACK
    Tool.SYNC -> G.CLOUD
    Tool.DOWNLOADS -> G.DOWNLOAD
    Tool.NEW -> G.PLUS
    Tool.SETTINGS -> G.SETTINGS
}

@Composable
fun Dock(modifier: Modifier = Modifier, page: BrowserTab? = null, preview: List<Tool>? = null,
         select: ((Int) -> Unit)? = null) {
    val n = nav
    val tools = preview ?: if (page == null) browser.config.dockTools() else listOf(Tool.AI, Tool.TABS)
    val base = if (page == null) modifier.glass(34, true).height(64.dp) else modifier.height(56.dp)
    Row(base.fillMaxWidth().padding(horizontal = if (page == null) 10.dp else 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        if (page != null) {
            Tap(G.ARROW_LEFT, "后退", 23, click = n::back)
            Tap(G.ARROW_RIGHT, "前进", 23, page.canGoForward, click = n.vm::goForward)
        }
        tools.forEachIndexed { index, tool ->
            Box(Modifier.size(46.dp).clip(CircleShape).semantics { contentDescription = tool.label }
                .clickable { if (select != null) select(index) else n.run(tool) }, Alignment.Center) {
                when (tool) {
                    Tool.AI -> Lens(page != null)
                    Tool.TABS -> Box(Modifier.height(22.dp).widthIn(min = 22.dp)
                        .border(1.75.dp, pal.textPrimary, RoundedCornerShape(7.dp)).padding(horizontal = 3.dp),
                        Alignment.Center) {
                        val count = browser.activeSpaceTabs.size
                        Label(if (count > 99) "99+" else count.toString(), 13, bold = true)
                    }
                    else -> Symbol(tool.glyph, 22)
                }
            }
        }
        Tap(G.ELLIPSIS, "更多", 24) { if (preview == null) n.show(Sheet.TOOLS) }
    }
}

@Composable
private fun Lens(small: Boolean) {
    val glass = Brush.radialGradient(listOf(lerp(pal.ctaBg, pal.glow, .65f), pal.ctaBg, lerp(pal.ctaBg, pal.glow, .33f)),
        center = androidx.compose.ui.geometry.Offset.Zero, radius = with(androidx.compose.ui.platform.LocalDensity.current) { 53.dp.toPx() })
    Box(Modifier.size(if (small) 39.dp else 45.dp).background(glass, CircleShape)
        .border(1.dp, pal.lip, CircleShape), Alignment.Center) { Symbol(G.SPARKLES, 22, pal.ctaFg) }
}

@Composable
fun WebBar(tab: BrowserTab) {
    val n = nav
    Column(Modifier.padding(horizontal = 14.dp).padding(top = 5.dp, bottom = 13.dp)
        .glass(31, true).padding(start = 7.dp, top = 7.dp, end = 7.dp)) {
        Row(Modifier.fillMaxWidth().background(lerp(pal.sheet, pal.glow, .19f), CircleShape),
            verticalAlignment = Alignment.CenterVertically) {
            Tap(G.SHIELD_CHECK, "拦截与站点信息", 19) { n.show(Sheet.SECURITY) }
            Box(Modifier.weight(1f).height(46.dp).clickable { n.search(tab.url) }, Alignment.Center) {
                Label(webHost(tab.url).ifBlank { tab.url }, bold = true)
            }
            Tap(if (tab.isLoading) G.X else G.ROTATE_CW, if (tab.isLoading) "停止" else "刷新", 18,
                click = n.vm::reloadOrStop)
        }
        Dock(page = tab)
    }
}

@Composable
fun FindBar(tab: BrowserTab) {
    val n = nav
    var query by remember(tab.id) { mutableStateOf("") }
    var counter by remember { mutableStateOf("") }
    DisposableEffect(tab.id) {
        val view = n.vm.webViewPool.getIfAlive(tab.id)
        view?.setFindListener { i, count, done -> if (done) counter = if (count == 0) "0/0" else "${i+1}/$count" }
        onDispose { view?.setFindListener(null) }
    }
    Row(Modifier.padding(start = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        SearchField(query, "页内查找", Modifier.weight(1f), true, submit = { n.vm.findNext(true) }) {
            query = it
            n.vm.findInPage(it)
        }
        if (query.isNotBlank()) Label(counter, 12)
        Tap(G.CHEVRON_UP, "上一个") { n.vm.findNext(false) }
        Tap(G.CHEVRON_DOWN, "下一个") { n.vm.findNext(true) }
        Tap(G.X, "关闭查找", click = n::closeFind)
    }
}

@Composable
fun SearchPage() {
    val n = nav
    val st = browser
    val term = n.query.trim()
    val go = {
        if (term.isNotEmpty()) {
            n.browse()
            if (n.ask) {
                n.vm.setAiAttachPage(false)
                n.draftPrompt = term
                n.show(Sheet.AI)
                if (st.config.ai.apiKey.isBlank()) n.show(Sheet.MODEL, true)
                else {
                    n.vm.sendAiMessage(term, includePage = false)
                    n.draftPrompt = ""
                }
            } else {
                val address = n.vm.normalizeInputToUrl(term)
                val existing = st.tabs.firstOrNull { !it.isNewTab && it.url == address }
                if (existing != null) n.vm.switchTab(existing.id) else n.vm.navigateActive(term)
            }
        }
    }
    Column(Modifier.fillMaxSize().padding(top = 10.dp, bottom = 14.dp)) {
        Row(Modifier.padding(start = 5.dp, end = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Tap(G.ARROW_LEFT, "取消", click = n::back)
            SearchField(n.query, if (n.ask) "向 Lucent AI 提问" else "搜索或输入网址", Modifier.weight(1f), true,
                if (n.ask) G.SPARKLES else G.SEARCH, if (n.ask) ImeAction.Send else ImeAction.Search, go) { n.query = it }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 18.dp)) {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                Chip("探索", !n.ask) { n.ask = false }
                Chip("问 AI", n.ask, icon = G.SPARKLES) { n.ask = true }
                Spacer(Modifier.weight(1f))
                Chip(if (n.ask) "模型设置" else st.searchEngine.label.substringBefore(' '), false, icon = G.CHEVRON_DOWN) {
                    n.show(if (n.ask) Sheet.MODEL else Sheet.ENGINE)
                }
            }
            if (n.ask) {
                Section("试试这样问")
                Block {
                    listOf("如何规划一次半日游？", "帮我列一份旅行清单", "解释一下 git rebase").forEach { prompt ->
                        Choice(G.CORNER_LEFT_UP, prompt) { n.query = prompt }
                    }
                }
            } else Suggestions(term, go)
        }
        Row(Modifier.padding(horizontal = 18.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Symbol(G.SHIELD_CHECK, 17, pal.textSecondary)
            Label(if (n.ask) "不附带网页正文" else "仅在本机匹配，提交后搜索", 12, pal.textSecondary,
                modifier = Modifier.weight(1f))
            Action(if (n.ask) "提问" else "前往", enabled = term.isNotEmpty(), icon = G.ARROW_RIGHT, click = go)
        }
    }
}

@Composable
private fun Suggestions(term: String, go: () -> Unit) {
    val st = browser
    val n = nav
    val found = remember(term, st.tabs, st.spaces, st.bookmarks, st.history) {
        suggestions(term, st.tabs, st.spaces, st.bookmarks, st.history)
    }
    Section(if (term.isBlank()) "最近打开" else "标签、书签与历史")
    Block {
        if (found.isEmpty()) Empty("没有匹配的本机记录")
        found.forEachIndexed { index, suggestion ->
            val site = suggestion.site
            if (index > 0) Rule()
            SiteRow(site.title, site.url, suggestion.source + " · " + webHost(site.url),
                end = { Symbol(if (suggestion.tabId != null) G.PANELS_TOP_LEFT else G.ARROW_UP_RIGHT, 17) }) {
                if (suggestion.tabId == null) n.openUrl(site.url) else {
                    n.vm.switchTab(suggestion.tabId)
                    n.browse()
                }
            }
        }
    }
    if (term.isNotBlank()) {
        Section("搜索")
        Block {
            Choice(G.SEARCH, term, end = { Label("使用" + st.searchEngine.label.substringBefore(' ') + "搜索", 12, pal.textMuted) }, click = go)
            st.history.asSequence().filter { it.title.contains(term, true) && it.title != term }
                .take(2).forEach { visit -> Choice(G.HISTORY, visit.title, end = { Symbol(G.CORNER_LEFT_UP, 16) }) { n.query = visit.title } }
        }
    }
}
