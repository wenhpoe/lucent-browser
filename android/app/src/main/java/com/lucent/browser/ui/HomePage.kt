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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import com.lucent.browser.R
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.delay

@Composable
fun Logo() = Image(painterResource(R.mipmap.ic_launcher), null, Modifier.size(32.dp), contentScale = ContentScale.Fit)

@Composable
fun HomePage() {
    val n = nav
    val st = browser
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val small = maxWidth < 363.dp
        val short = maxHeight < 785.dp
        val inset = if (small) 16.dp else 21.dp
        val rhythm = ((maxHeight.value - 695f) / 150f).coerceIn(0f, 1.45f)
        Column(Modifier.fillMaxSize()) {
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(horizontal = inset, vertical = if (short) 6.dp else 10.dp)) {
                Masthead()
                Clock(small, rhythm)
                Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).glass(32, true)
                    .padding(start = if (small) 14.dp else 19.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.weight(1f).height(52.dp).clickable { n.search() },
                        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Symbol(G.SEARCH, 22, pal.textSecondary)
                        Label("搜索或输入网址", if (small) 14 else 16, pal.textSecondary)
                    }
                    Box(Modifier.size(1.dp, 22.dp).background(pal.textPrimary.copy(alpha = .16f)))
                    Chip("问 AI", false, icon = G.SPARKLES, padding = if (small) 8 else 14) { n.search(ai = true) }
                }
                Shortcuts(small, rhythm)
                ContinueBrowsing(st)
                Spacer(Modifier.height((5 + 7 * rhythm).dp))
                HomeBookmarks(st)
            }
            Dock(Modifier.padding(horizontal = inset).padding(top = 7.dp, bottom = if (short) 12.dp else 21.dp))
        }
    }
}

@Composable
private fun Masthead() {
    val n = nav
    val st = browser
    Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp)) {
        Logo()
        Text("Lucent", fontSize = 21.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-.7).sp)
        Spacer(Modifier.weight(1f))
        Row(Modifier.height(46.dp).clickable { n.open(Page.TABS) }, verticalAlignment = Alignment.CenterVertically) {
            Label(st.activeSpace?.displayName.orEmpty().let { if (it.endsWith("空间")) it else it + "空间" },
                13, modifier = Modifier.widthIn(max = 95.dp))
            Symbol(G.CHEVRON_DOWN, 15)
        }
        Box(Modifier.size(44.dp).clickable { n.open(Page.DEVICES) }.semantics { contentDescription = "设备与同步" },
            contentAlignment = Alignment.Center) {
            Symbol(if (st.isGithubSignedIn) G.CLOUD else G.CLOUD_OFF, 23)
            if (st.isGithubSignedIn && st.config.lastSyncedAt != null && st.config.lastSyncError == null) {
                Box(Modifier.offset(9.dp, 6.dp).size(13.dp).background(pal.ctaBg, CircleShape), Alignment.Center) {
                    Symbol(G.CHECK, 10, pal.ctaFg)
                }
            }
        }
    }
}

@Composable
private fun Clock(small: Boolean, rhythm: Float) {
    val time by produceState(LocalDateTime.now()) {
        while (true) {
            value = LocalDateTime.now()
            delay(60000L - System.currentTimeMillis() % 60000L)
        }
    }
    Column(Modifier.fillMaxWidth().padding(top = (10 + rhythm * 13).dp, bottom = (17 + rhythm * 11).dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        val size = if (small) 61 else (69 + 9 * rhythm).toInt()
        Text(time.format(DateTimeFormatter.ofPattern("HH:mm")), fontFamily = FontFamily.SansSerif,
            fontWeight = FontWeight.Light, fontSize = size.sp, letterSpacing = (-.055 * size).sp,
            lineHeight = (size * 1.13).sp, style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"))
        Label(time.format(DateTimeFormatter.ofPattern("M 月 d 日　EEEE", Locale.CHINA)), 14)
    }
}

@Composable
private fun Shortcuts(small: Boolean, rhythm: Float) {
    val n = nav
    val sites = browser.config.shortcuts.take(4)
    Row(Modifier.fillMaxWidth().padding(top = (18 + rhythm * 8).dp, bottom = (12 + rhythm * 6).dp),
        horizontalArrangement = Arrangement.Center) {
        for (index in 0..sites.size) {
            val site = sites.getOrNull(index)
            Column(Modifier.weight(1f).clickable {
                if (site == null) n.show(Sheet.SITES) else n.openUrl(site.url)
            }, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(if (small) 44.dp else 49.dp).glass(17), Alignment.Center) {
                    if (site == null) Symbol(G.PLUS, 22) else SiteIcon(site.url, 26)
                }
                Spacer(Modifier.height(7.dp))
                Label(site?.title ?: "编辑", if (small) 12 else 13)
            }
        }
    }
}

@Composable
private fun ContinueBrowsing(st: BrowserUiState) {
    val n = nav
    val other = remember(st.devices, st.config.deviceId) {
        st.peers.firstNotNullOfOrNull { device ->
            val session = device.session
            session.tabs.filter { it.url.isWebPage() }.maxByOrNull { if (it.id == session.activeTabId) Long.MAX_VALUE else it.lastActiveAt }
                ?.let { device to it }
        }
    }
    val recent = st.history.find { it.url != other?.second?.url }
    Heading("继续浏览", if (other != null) "其他设备" else "历史记录") {
        if (other != null) n.open(Page.DEVICES) else n.library(Shelf.HISTORY)
    }
    other?.let { (device, item) ->
        Box(Modifier.fillMaxWidth().height(110.dp).glass(fill = lerp(pal.sheet, pal.glow, .16f))
            .clickable { n.openUrl(item.url) }) {
            val cover = Modifier.align(Alignment.CenterEnd).fillMaxWidth(.65f).fillMaxHeight()
            val preview = st.tabs.firstNotNullOfOrNull { tab ->
                if (tab.url == item.url) n.vm.webViewPool.images.preview(tab.id) else null
            }
            if (preview != null) Image(preview.asImageBitmap(), null, cover, contentScale = ContentScale.Crop)
            else Silk(st.theme, cover)
            Box(Modifier.matchParentSize().background(Brush.horizontalGradient(
                .34f to lerp(pal.sheet, pal.glow, .16f), .78f to Color.Transparent)))
            Column(Modifier.align(Alignment.CenterStart).fillMaxWidth(.72f).padding(start = 17.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Symbol(device.glyph, 16, pal.textSecondary)
                    Label(device.deviceName, 13, pal.textSecondary)
                }
                Label(item.label, 17, bold = true)
                Label(webHost(item.url) + " · " + relative(device.updatedAt), 12, pal.textSecondary)
            }
            Box(Modifier.align(Alignment.TopEnd).padding(12.dp).size(30.dp).glass(15), Alignment.Center) {
                Symbol(G.ARROW_UP_RIGHT, 18)
            }
        }
    }
    if (recent != null) Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable { n.openUrl(recent.url) }
        .padding(horizontal = 5.dp), horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.CenterVertically) {
        SiteIcon(recent.url, 24)
        Label(recent.title, modifier = Modifier.weight(1f))
        Symbol(G.SMARTPHONE, 13, pal.textMuted)
        Label(relative(recent.time), 12, pal.textMuted)
    }
    if (recent == null && other == null) Empty(if (st.config.saveHistory) "浏览过的网页会出现在这里" else "已关闭浏览历史记录")
}

@Composable
private fun HomeBookmarks(st: BrowserUiState) {
    val n = nav
    Heading("我的书签", "全部 " + st.bookmarks.size) { n.library(Shelf.BOOKS) }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(15.dp)) {
        for (mark in st.bookmarks.take(2)) {
            Row(Modifier.weight(1f).height(48.dp).clickable { n.openUrl(mark.url) }.padding(start = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically) {
                SiteIcon(mark.url, 25)
                Label(mark.title, 14)
            }
        }
        if (st.bookmarks.isEmpty()) Action("添加书签", Modifier.fillMaxWidth(), G.PLUS, false) { n.bookmark(null) }
    }
}
