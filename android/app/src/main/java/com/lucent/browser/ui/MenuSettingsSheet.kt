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
import android.content.Context
import android.content.Intent
import android.print.PrintAttributes
import android.print.PrintManager
import androidx.compose.ui.platform.LocalContext
import kotlin.math.roundToInt

data class GridItem(val icon: G, val label: String, val selected: Boolean = false, val click: () -> Unit)

@Composable
fun ActionGrid(items: List<GridItem>) {
    items.chunked(4).forEach { row ->
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            for (item in row) {
                Column(Modifier.weight(1f).heightIn(min = 70.dp).clip(RoundedCornerShape(15.dp))
                    .background(if (item.selected) pal.tintSoft else Color.Transparent).clickable(onClick = item.click),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically)) {
                    Symbol(item.icon, 22)
                    Label(item.label, 13, bold = item.selected)
                }
            }
        }
    }
}

@Composable
fun MenuSettingsSheet() {
    val n = nav
    val web = browser.activeTab?.takeUnless { it.isNewTab }
    if (web == null) SheetTitle("常用工具") else {
        SheetTitle(web.label, webHost(web.url)) { SiteIcon(web.url, 41) }
        Rule()
        Spacer(Modifier.height(10.dp))
        PageActions(web)
        Spacer(Modifier.height(10.dp))
        Rule()
        ZoomControl(web)
    }
    ActionGrid(listOf(
        GridItem(G.BOOKMARK, "书签") { n.library(Shelf.BOOKS) },
        GridItem(G.HISTORY, "历史") { n.library(Shelf.HISTORY) },
        GridItem(G.DOWNLOAD, "下载") { n.library(Shelf.FILES) },
        GridItem(G.ROTATE_CCW, "最近关闭") { n.library(Shelf.CLOSED) }
    ))
    Rule()
    if (web == null) Choice(G.PLUS, "新标签页", click = n::newTab)
    else Toggle(G.MONITOR, "桌面版网站", web.desktopMode) {
        n.vm.toggleDesktopMode()
        n.dismiss()
    }
    Choice(G.CLOUD, "设备与同步") { n.open(Page.DEVICES) }
    Choice(G.SETTINGS, "设置") { n.open(Page.SETTINGS) }
}

@Composable
private fun PageActions(tab: BrowserTab) {
    val n = nav
    val mark = browser.bookmarks.find { it.url == tab.url }
    val reading = n.page == Page.READER
    ActionGrid(listOf(
        GridItem(if (mark == null) G.BOOKMARK_PLUS else G.BOOKMARK_CHECK, if (mark == null) "添加书签" else "编辑书签") {
            n.bookmark(mark, Site(tab.label, tab.url))
        },
        GridItem(G.SHARE_2, "分享") { n.show(Sheet.SHARE) },
        GridItem(G.LINK_2, "复制链接") {
            n.vm.copyText("链接", tab.url)
            n.dismiss()
        },
        GridItem(G.SEND, "发到设备") { n.send(Scope.PAGE) },
        GridItem(G.BOOK_OPEN, if (reading) "原网页" else "阅读模式") {
            if (reading) n.browse() else n.open(Page.READER)
        },
        GridItem(G.LANGUAGES, if (tab.bilingualTranslated) "显示原文" else "双语翻译") {
            n.browse()
            n.vm.toggleBilingualTranslateActive()
        },
        GridItem(G.SCAN_SEARCH, "页内查找") {
            n.browse()
            n.find = true
        },
        GridItem(G.FILE_DOWN, "保存 PDF") { n.show(Sheet.PDF) }
    ))
}

@Composable
private fun ZoomControl(tab: BrowserTab) {
    val vm = nav.vm
    val zoom = (tab.zoomFactor * 100).roundToInt().coerceIn(75, 200)
    Row(Modifier.padding(top = 14.dp, bottom = 6.dp).fillMaxWidth().glass(16)
        .padding(start = 16.dp, top = 3.dp, bottom = 3.dp, end = 8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Label("网页缩放", modifier = Modifier.weight(1f))
        Tap(G.MINUS, "缩小", 18, zoom > 75) { vm.setPageZoom(zoom - 10) }
        Box(Modifier.size(52.dp, 46.dp).clickable { vm.setPageZoom(100) }, Alignment.Center) { Label("$zoom%") }
        Tap(G.PLUS, "放大", 18, zoom < 200) { vm.setPageZoom(zoom + 10) }
    }
}

@Composable
fun WebTool(sheet: Sheet) {
    val n = nav
    val st = browser
    val tab = st.activeTab ?: return
    if (sheet == Sheet.SECURITY) {
        SheetTitle("网站信息")
        SiteRow(tab.label, tab.url) { n.search(tab.url) }
        Toggle(G.SHIELD_CHECK, "拦截广告与跟踪", st.config.adBlockEnabled, "本页已拦截 ${tab.blockedCount} 次请求") { on ->
            n.vm.updateConfig { it.copy(adBlockEnabled = on) }
        }
        return
    }
    val context = LocalContext.current
    val pdf = sheet == Sheet.PDF
    SheetTitle(if (pdf) "保存为 PDF" else "分享网页")
    SiteRow(tab.label, tab.url) { n.search(tab.url) }
    if (pdf) Section("在系统打印页面选择「另存为 PDF」")
    Action(if (pdf) "打开打印预览" else "打开系统分享", Modifier.fillMaxWidth()) {
        runCatching {
            if (pdf) printPage(context, n.vm, tab)
            else {
                val share = Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, tab.url).putExtra(Intent.EXTRA_SUBJECT, tab.label)
                context.startActivity(Intent.createChooser(share, "分享网页"))
            }
        }.onFailure { n.vm.showToast(if (pdf) "无法打开打印预览，请等待网页加载完成" else "无法打开系统分享") }
        n.dismiss()
    }
    if (!pdf) Choice(G.SEND, "发送到其他设备") { n.send(Scope.PAGE, tab.id) }
}

private fun printPage(context: Context, vm: BrowserViewModel, tab: BrowserTab) {
    val web = requireNotNull(vm.webViewPool.getIfAlive(tab.id))
    check(!tab.isLoading)
    val manager = context.getSystemService(PrintManager::class.java)
    val title = tab.label.take(80)
    manager.print(title, web.createPrintDocumentAdapter(title), PrintAttributes.Builder().build())
}
