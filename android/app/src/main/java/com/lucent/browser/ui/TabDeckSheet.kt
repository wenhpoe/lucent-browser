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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics

private data class GroupKey(val space: String, val group: String?)

@Composable
fun TabDeckSheet() {
    val n = nav
    val st = browser
    var query by rememberSaveable { mutableStateOf("") }
    val compact = st.config.compactTabs
    val cross = query.isNotBlank()
    val groups = remember(st.tabs, st.tabGroups, st.spaces, st.activeSpaceId, query) {
        val term = query.trim()
        val titles = st.tabGroups.associate { it.id to it.name }
        val names = st.spaces.associate { it.id to it.displayName }
        val rows = if (!cross) st.activeSpaceTabs else st.tabs.filter {
            listOf(it.label, it.url, titles[it.groupId], names[it.spaceId]).any { value -> value?.contains(term, true) == true }
        }
        rows.sortedByDescending { it.isPinned }.groupBy { GroupKey(it.spaceId, it.groupId) }
    }
    Column(Modifier.fillMaxSize()) {
        Top("空间与标签") {
            Tap(if (compact) G.LAYOUT_GRID else G.LIST, "切换列表和卡片") {
                n.vm.updateConfig { it.copy(compactTabs = !compact) }
            }
            Tap(G.ELLIPSIS, "管理标签") { n.show(Sheet.MANAGE) }
        }
        SearchField(query, "搜索所有空间、分组和标签", Modifier.padding(horizontal = 17.dp)) { query = it }
        if (!cross) SpaceStrip(st)
        LazyColumn(Modifier.weight(1f).padding(horizontal = 17.dp), contentPadding = PaddingValues(bottom = 7.dp)) {
            if (groups.isEmpty()) item { Empty(if (cross) "没有匹配的标签" else "这个空间还没有标签") }
            groups.forEach { (key, tabs) ->
                val group = st.tabGroups.find { it.id == key.group }
                val spaceName = if (cross) st.spaces.find { it.id == key.space }?.displayName else null
                item { GroupHeader(group, tabs, spaceName) }
                if (group?.collapsed != true || cross) {
                    if (compact) items(tabs, key = { it.id }) { tab -> CompactTab(tab) }
                    else items(tabs.chunked(2), key = { it.first().id }) { pair -> TabPair(pair, tabs.size > 2) }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp).height(60.dp)
            .glass(32, true).padding(horizontal = 10.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Tap(G.HISTORY, "最近关闭") { n.library(Shelf.CLOSED) }
            Action("新标签页", icon = G.PLUS, click = n::newTab)
            Tap(G.CLOUD, "设备与同步") { n.open(Page.DEVICES) }
        }
    }
}

@Composable
private fun SpaceStrip(st: BrowserUiState) {
    val n = nav
    val counts = remember(st.tabs) { st.tabs.groupingBy { it.spaceId }.eachCount() }
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 17.dp, top = 8.dp, end = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        st.spaces.forEach { space ->
            Chip(space.displayName + "  " + (counts[space.id] ?: 0), st.activeSpaceId == space.id) {
                n.vm.switchSpace(space.id)
            }
        }
        Tap(G.PLUS, "新建空间") { n.show(Sheet.NEW_SPACE) }
    }
}

@Composable
private fun GroupHeader(group: BrowserTabGroup?, tabs: List<BrowserTab>, space: String?) {
    val n = nav
    val color = Color(TabGroupColor.fromId(group?.color ?: "slate").argb)
    val title = (space?.let { "$it · " } ?: "") + (group?.name ?: "未分组")
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).height(46.dp).clickable(enabled = group != null && space == null) {
            group?.let { n.vm.toggleGroupCollapsed(it.id) }
        }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(9.dp).background(color, CircleShape))
            Label(title, bold = true, modifier = Modifier.weight(1f, false))
            Label(tabs.size.toString(), 13, pal.textMuted)
            if (group != null && space == null) Symbol(if (group.collapsed) G.CHEVRON_RIGHT else G.CHEVRON_DOWN, 15)
        }
        if (group != null && space == null) Tap(G.SEND, "发送$title", 17) { n.send(Scope.GROUP, tabs.first().id) }
    }
}

private fun BrowserNav.manage(tab: BrowserTab) {
    tabId = tab.id
    show(Sheet.TAB)
}

@Composable
private fun CompactTab(tab: BrowserTab) {
    val n = nav
    val status = when {
        tab.isPinned -> "已固定 · "
        tab.isHibernated -> "休眠 · "
        else -> ""
    }
    Box(Modifier.fillMaxWidth().padding(bottom = 2.dp).glass(15).padding(start = 12.dp)) {
        SiteRow(tab.label, tab.url, status + webHost(tab.url), end = {
            Tap(G.ELLIPSIS, "管理" + tab.label, 18) { n.manage(tab) }
            Tap(G.X, "关闭" + tab.label, 18) { n.vm.closeTab(tab.id) }
        }) {
            n.vm.switchTab(tab.id)
            n.browse()
        }
    }
}

@Composable
private fun TabPair(pair: List<BrowserTab>, multiple: Boolean) {
    Row(Modifier.fillMaxWidth().padding(bottom = if (multiple) 9.dp else 0.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        pair.forEach { tab -> Box(Modifier.weight(1f)) { TabCard(tab) } }
        if (pair.size == 1) Spacer(Modifier.weight(1f))
    }
}

@Composable
private fun TabCard(tab: BrowserTab) {
    val n = nav
    val border = if (browser.activeTabId == tab.id) Modifier.border(1.75.dp, pal.tint, RoundedCornerShape(19.dp)) else Modifier
    Column(Modifier.fillMaxWidth().glass(19).then(border).padding(start = 5.dp, end = 5.dp, bottom = 5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).height(44.dp).clickable { n.manage(tab) }.padding(start = 6.dp),
                Arrangement.spacedBy(7.dp), Alignment.CenterVertically) {
                if (tab.isPinned) Symbol(G.PIN, 15) else SiteIcon(tab.url, 17)
                Label(tab.label, 13, bold = true)
            }
            Tap(G.X, "关闭" + tab.label, 17) { n.vm.closeTab(tab.id) }
        }
        Box(Modifier.fillMaxWidth().height(81.dp).clip(RoundedCornerShape(13.dp)).background(pal.glassSubtle)
            .clickable { n.vm.switchTab(tab.id)
                n.browse() }) {
            val photo = n.vm.webViewPool.images.preview(tab.id)
            when {
                photo != null -> Image(photo.asImageBitmap(), null, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
                tab.isNewTab -> Silk(browser.theme, Modifier.matchParentSize())
                else -> Column(Modifier.padding(10.dp)) {
                    SiteIcon(tab.url, 22)
                    Label(webHost(tab.url), 12, modifier = Modifier.padding(top = 5.dp, end = 22.dp))
                }
            }
            if (tab.isHibernated) Row(Modifier.align(Alignment.BottomStart).padding(6.dp)
                .background(Color(0xcc0d1424), CircleShape).padding(horizontal = 7.dp, vertical = 3.dp),
                Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
                Symbol(G.MOON, 13, Color.White)
                Label("休眠", 12, Color.White)
            }
            Box(Modifier.align(Alignment.BottomEnd).size(44.dp).semantics { contentDescription = "管理" + tab.label }
                .clickable { n.manage(tab) }, Alignment.Center) {
                Box(Modifier.size(29.dp).glass(15, fill = pal.sheet.copy(alpha = .84f)), Alignment.Center) { Symbol(G.ELLIPSIS, 18) }
            }
        }
    }
}
