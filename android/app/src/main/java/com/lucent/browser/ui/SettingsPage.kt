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

@Composable
fun SettingsPage() {
    val n = nav
    val st = browser
    Column(Modifier.fillMaxSize()) {
        Top("设置")
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 18.dp)) {
            Label("外观", 13, pal.textSecondary)
            ThemePicker(st.theme)
            Block {
                Choice(G.SLIDERS_HORIZONTAL, "自定义底部工具栏", minHeight = 50) { n.show(Sheet.DOCK) }
                Rule()
                Choice(G.LAYOUT_GRID, "常用网站", minHeight = 50) { n.show(Sheet.SITES) }
            }
            Section("浏览")
            Block {
                Choice(G.SEARCH, "默认搜索引擎", minHeight = 50, end = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Label(st.searchEngine.label.substringBefore(' '), 12, pal.textMuted)
                        Symbol(G.CHEVRON_RIGHT, 17, pal.textMuted)
                    }
                }) { n.show(Sheet.ENGINE) }
                Rule()
                Choice(G.SPARKLES, "AI 助手与模型", minHeight = 50) { n.show(Sheet.MODEL) }
                Rule()
                Choice(G.DOWNLOAD, "下载管理", minHeight = 50) { n.library(Shelf.FILES) }
            }
            Section("隐私与同步")
            Block {
                Toggle(G.SHIELD_CHECK, "拦截广告与跟踪", st.config.adBlockEnabled, minHeight = 50) { on ->
                    n.vm.updateConfig { it.copy(adBlockEnabled = on) }
                }
                Rule()
                Toggle(G.HISTORY, "保存浏览历史", st.config.saveHistory, "仅保存在本机，关闭后停止记录", minHeight = 50) { on ->
                    n.vm.updateConfig { it.copy(saveHistory = on) }
                }
                Rule()
                Choice(G.CLOUD, "设备与同步", minHeight = 50) { n.open(Page.DEVICES) }
                Rule()
                Choice(G.TRASH_2, "清除浏览历史", minHeight = 50) { n.show(Sheet.CLEAR) }
            }
            Spacer(Modifier.height(13.dp))
            AboutEntry()
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun ThemePicker(active: LucentThemeId) {
    val vm = nav.vm
    val themes = listOf(LucentThemeId.ALABASTER, LucentThemeId.GRAPHITE, LucentThemeId.SAGE, LucentThemeId.MIST)
    Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 15.dp), Arrangement.spacedBy(9.dp)) {
        for (mode in themes) {
            val ink = paletteFor(mode)
            val selected = mode == active
            Column(Modifier.weight(1f).clickable { vm.updateConfig { it.copy(themeId = mode.id) } },
                horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.fillMaxWidth().height(69.dp).clip(RoundedCornerShape(16.dp)), Alignment.Center) {
                    Silk(mode, Modifier.fillMaxWidth().requiredHeight(145.dp).offset(y = 26.dp))
                    Box(Modifier.fillMaxWidth(.77f).background(ink.glassElevated, CircleShape).padding(5.dp)) {
                        Symbol(G.SEARCH, 13, ink.textPrimary)
                    }
                    if (selected) Box(Modifier.align(Alignment.BottomEnd).padding(6.dp).size(21.dp)
                        .background(ink.ctaBg, CircleShape), Alignment.Center) { Symbol(G.CHECK, 14, ink.ctaFg) }
                }
                Spacer(Modifier.height(7.dp))
                Label(mode.label, 12, bold = selected)
            }
        }
    }
}

@Composable
fun ToolbarEditor() {
    val n = nav
    var slot by remember { mutableIntStateOf(0) }
    val initial = browser.config.dockTools()
    var draft by remember { mutableStateOf(initial) }
    SheetTitle("自定义底部工具栏")
    Section("选择首页按钮的位置，再点下方功能进行替换或交换。")
    Column(Modifier.fillMaxWidth().background(pal.tintSoft, RoundedCornerShape(22.dp))
        .padding(start = 9.dp, end = 9.dp, top = 18.dp, bottom = 4.dp)) {
        Dock(preview = draft, select = { slot = it })
        Row(Modifier.fillMaxWidth()) {
            draft.forEachIndexed { i, tool ->
                Box(Modifier.weight(1f).height(46.dp).clickable { slot = i }, Alignment.Center) {
                    Label(tool.label, 13, if (slot == i) pal.tint else pal.textSecondary, slot == i)
                    if (slot == i) Box(Modifier.align(Alignment.BottomCenter).size(22.dp, 2.dp).background(pal.tint))
                }
            }
            Box(Modifier.weight(1f).height(46.dp), Alignment.Center) { Label("更多", 13, pal.textMuted) }
        }
    }
    Spacer(Modifier.height(20.dp))
    ActionGrid(Tool.entries.map { tool -> GridItem(tool.glyph, tool.label, tool == draft[slot]) {
        draft = draft.assignTool(slot, tool)
    } })
    Row(Modifier.fillMaxWidth().padding(top = 22.dp), Arrangement.spacedBy(12.dp)) {
        Action("恢复默认", primary = false) { draft = defaultDock }
        Action("完成", Modifier.weight(1f)) {
            if (n.vm.updateConfig { it.copy(toolbar = draft.map(Tool::name)) }) n.dismiss()
        }
    }
}

@Composable
fun SiteEditor() {
    val n = nav
    val st = browser
    var picked by remember { mutableStateOf(st.config.shortcuts.take(4)) }
    val all = remember(st.config.shortcuts, st.bookmarks, st.history) {
        (st.config.shortcuts + defaultLinks + st.bookmarks.map { Site(it.title, it.url) } +
            st.history.map { Site(it.title, it.url) }).distinctBy { it.url }.filter { it.url.isWebPage() }
    }
    SheetTitle("编辑常用网站")
    Section("从常用网站、书签和历史中选择，最多 4 个。")
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 340.dp)) {
        items(all, key = { it.url }) { site ->
            val checked = picked.any { it.url == site.url }
            val toggle = {
                if (checked) picked = picked.filterNot { it.url == site.url }
                else if (picked.size < 4) picked = picked + site
                else n.vm.showToast("请先取消一个已选网站")
            }
            SiteRow(site.title, site.url, end = {
                Tap(if (checked) G.CIRCLE_CHECK else G.CIRCLE_PLUS, "选择" + site.title,
                    enabled = checked || picked.size < 4, click = toggle)
            }, click = toggle)
        }
    }
    Spacer(Modifier.height(12.dp))
    Action("完成 · ${picked.size}/4", Modifier.fillMaxWidth()) {
        if (n.vm.updateConfig { it.copy(shortcuts = picked) }) n.dismiss()
    }
}

@Composable
fun EnginePicker() {
    val n = nav
    val selected = browser.searchEngine
    SheetTitle("默认搜索引擎")
    SearchEngine.entries.forEach { engine ->
        Choice(G.SEARCH, engine.label, end = { if (engine == selected) Symbol(G.CHECK) }) {
            if (n.vm.updateConfig { it.copy(searchEngineId = engine.id) }) n.back()
        }
    }
}
