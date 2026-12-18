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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.saveable.rememberSaveable
import java.time.LocalDate
import java.time.format.DateTimeFormatter

@Composable
fun LibraryPage() {
    val n = nav
    var query by rememberSaveable(n.shelf) { mutableStateOf("") }
    Column(Modifier.fillMaxSize()) {
        Top("资料库") { Tap(G.SETTINGS, "设置") { n.open(Page.SETTINGS) } }
        Column(Modifier.padding(horizontal = 18.dp)) {
            Row(Modifier.fillMaxWidth().background(pal.glassSubtle, CircleShape).padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                Shelf.entries.forEach { item ->
                    val active = n.shelf == item
                    val selected = if (active) Modifier.glass(22, fill = if (pal.isDark) pal.ctaBg else pal.sheet) else Modifier
                    Box(Modifier.weight(if (item == Shelf.CLOSED) 1.28f else 1f).heightIn(min = 44.dp).then(selected)
                        .clickable { n.shelf = item }, Alignment.Center) {
                        Label(item.label, 15, if (active && pal.isDark) pal.ctaFg else pal.textPrimary, active)
                    }
                }
            }
            Spacer(Modifier.height(17.dp))
            val hint = when (n.shelf) {
                Shelf.BOOKS -> "搜索书签、网址或文件夹"
                Shelf.HISTORY -> "搜索浏览历史"
                Shelf.FILES -> "搜索文件名"
                Shelf.CLOSED -> "搜索已关闭的标签"
            }
            SearchField(query, hint) { query = it }
            when (n.shelf) {
                Shelf.BOOKS -> Bookmarks(query.trim())
                Shelf.HISTORY -> History(query.trim())
                Shelf.FILES -> Downloads(query.trim())
                Shelf.CLOSED -> ClosedTabs(query.trim())
            }
        }
    }
}

@Composable
private fun Bookmarks(term: String) {
    val st = browser
    val n = nav
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val folders = remember(st.bookmarks) { st.bookmarks.map { it.folder }.distinct() }
    val folder = selected?.takeIf { it in folders }
    val rows = remember(term, folder, st.bookmarks) {
        st.bookmarks.filter { (folder == null || it.folder == folder) &&
            (it.url.contains(term, true) || it.title.contains(term, true) || it.folder.contains(term, true)) }
    }
    LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Chip("全部", folder == null, padding = 6, size = 13) { selected = null }
                for (f in folders) Chip(f, f == folder, icon = G.FOLDER, padding = 6, size = 13) { selected = f }
            }
            Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Label("${rows.size} 个书签", 13, pal.textSecondary)
                Chip("添加书签", false, icon = G.PLUS, padding = 4, size = 13) { n.bookmark(null) }
            }
        }
        if (rows.isEmpty()) item { Empty(if (st.bookmarks.isEmpty()) "还没有书签" else "没有匹配的书签") }
        itemsIndexed(rows, key = { _, mark -> mark.id }) { index, mark ->
            ListCell(index, rows.size) {
                SiteRow(mark.title, mark.url, end = {
                    Tap(G.ELLIPSIS, "编辑" + mark.title) { n.bookmark(mark) }
                }) { n.openUrl(mark.url) }
            }
        }
    }
}

@Composable
private fun ListCell(index: Int, count: Int, content: @Composable () -> Unit) {
    val top = if (index == 0) 21.dp else 0.dp
    val bottom = if (index == count - 1) 21.dp else 0.dp
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(top, top, bottom, bottom))
        .background(pal.glassSurface).padding(start = 15.dp, end = 5.dp)) {
        if (index > 0) Rule()
        content()
    }
}

@Composable
private fun History(term: String) {
    val st = browser
    val n = nav
    val today = LocalDate.now()
    val sections = remember(st.history, term, today) {
        st.history.filter { it.url.contains(term, true) || it.title.contains(term, true) }
            .groupBy { localDate(it.time).toLocalDate() }
    }
    LazyColumn(contentPadding = PaddingValues(bottom = 20.dp)) {
        item {
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Chip(if (st.config.saveHistory) "仅保存在本机" else "记录已关闭", false, icon = G.LOCK_KEYHOLE, padding = 1, size = 13) {
                    n.open(Page.SETTINGS)
                }
                Chip("清除记录", false, size = 13, padding = 3) { n.show(Sheet.CLEAR) }
            }
        }
        if (sections.isEmpty()) item { Empty(if (term.isEmpty()) "没有浏览历史" else "没有匹配的历史记录") }
        for ((date, rows) in sections) {
            item { Section(when (date) {
                today -> "今天"
                today.minusDays(1) -> "昨天"
                else -> date.toString()
            }) }
            itemsIndexed(rows, key = { _, visit -> visit.url }) { index, visit ->
                val time = localDate(visit.time).format(DateTimeFormatter.ofPattern("HH:mm"))
                ListCell(index, rows.size) {
                    SiteRow(visit.title, visit.url, time + " · " + webHost(visit.url), end = {
                        Tap(G.X, "删除此记录", 17, tint = pal.textMuted) { n.vm.removeHistory(visit.url) }
                    }) { n.openUrl(visit.url) }
                }
            }
        }
    }
}

@Composable
private fun ClosedTabs(term: String) {
    val n = nav
    val st = browser
    val rows = st.closedTabs.filter { it.tab.let { t -> t.url.contains(term, true) || t.title.contains(term, true) } }
    LazyColumn(contentPadding = PaddingValues(vertical = 18.dp)) {
        if (rows.isEmpty()) item { Empty("暂无最近关闭的标签") }
        items(rows, key = { it.tab.id }) { entry ->
            val tab = entry.tab
            val space = st.spaces.find { it.id == tab.spaceId }?.displayName.orEmpty()
            val group = st.tabGroups.find { it.id == tab.groupId }?.name ?: "未分组"
            val restore = {
                n.vm.restoreTab(tab.id)
                n.browse()
            }
            SiteRow(tab.label, tab.url, "$space · $group", end = { Tap(G.UNDO_2, "恢复", click = restore) }, click = restore)
        }
    }
}

@Composable
fun BookmarkEditor() {
    val n = nav
    val entry = n.mark
    val current = n.draftSite ?: browser.activeTab?.takeUnless { it.isNewTab }?.let { Site(it.label, it.url) }
    var title by remember { mutableStateOf(entry?.title ?: current?.title.orEmpty()) }
    var url by remember { mutableStateOf(entry?.url ?: current?.url.orEmpty()) }
    var folder by remember { mutableStateOf(entry?.folder ?: "默认收藏") }
    var deleting by remember { mutableStateOf(false) }
    SheetTitle(if (entry != null) "编辑书签" else "添加书签")
    Field("名称", title) { title = it }
    Field("网址", url) { url = it }
    Field("文件夹", folder) { folder = it }
    Spacer(Modifier.height(12.dp))
    Action("保存", Modifier.fillMaxWidth(), enabled = title.isNotBlank() && url.isNotBlank()) {
        if (n.vm.saveBookmark(entry?.id, title, url, folder)) n.dismiss()
    }
    if (entry != null) Choice(G.TRASH_2, if (deleting) "确认删除" else "删除书签", danger = true) {
        if (!deleting) deleting = true else {
            n.vm.removeBookmark(entry.id)
            n.dismiss()
        }
    }
}

@Composable
fun ClearHistory() {
    val n = nav
    SheetTitle("清除浏览历史？")
    Empty("清除本机浏览记录和最近关闭的标签。已打开的网页、书签和下载将保留。")
    Action("确认清除", Modifier.fillMaxWidth()) {
        n.vm.removeHistory()
        n.dismiss()
    }
    Choice(G.X, "取消", click = n::back)
}
