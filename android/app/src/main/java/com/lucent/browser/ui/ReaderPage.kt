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
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontFamily
import com.google.gson.Gson
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

// Use the already loaded DOM. Cross-origin images that taint a canvas are omitted.
private const val EXTRACT = """
(() => {
  const article = document.querySelector('article, main, [role=main]') || document.body;
  if (!article) return null;
  let cover = '';
  const image = [...article.querySelectorAll('img')].find(i => i.complete && i.naturalWidth > 360);
  if (image) {
    try {
      const c = document.createElement('canvas');
      c.width = 780;
      c.height = Math.min(640, Math.ceil(780 * image.naturalHeight / image.naturalWidth));
      c.getContext('2d').drawImage(image, 0, 0, 780, 780 * image.naturalHeight / image.naturalWidth);
      cover = c.toDataURL('image/jpeg', .82).split(',')[1];
    } catch (error) { cover = ''; }
  }
  const nodes = [...article.querySelectorAll('p,h2,h3,blockquote,li,pre')];
  const parts = nodes.filter(n => !n.closest('aside,nav,footer,form') && n.offsetHeight > 0 &&
    !n.querySelector('p,li,pre')).map(n => ({text: n.innerText.trim(), heading: /^H/.test(n.tagName)}))
    .filter(p => p.text);
  if (!parts.length) parts.push({text: article.innerText.trim(), heading:false});
  return {title: article.querySelector('h1')?.innerText || document.title, cover, parts};
})()
"""

private data class Paragraph(val text: String, val heading: Boolean)
private data class Article(val title: String, val parts: List<Paragraph>, val cover: String)

private suspend fun readArticle(vm: BrowserViewModel, tab: BrowserTab): Article? {
    val view = vm.webViewPool.getIfAlive(tab.id) ?: return null
    val data = withTimeoutOrNull(5000L) {
        suspendCancellableCoroutine<String> { continuation ->
            view.evaluateJavascript(EXTRACT) { if (continuation.isActive) continuation.resume(it ?: "null") }
        }
    } ?: return null
    if (view.url != tab.url || data.length > 3_500_000) return null
    return withContext(Dispatchers.Default) {
        runCatching { Gson().fromJson(data, Article::class.java)?.takeIf { a -> a.parts.any { it.text.isNotBlank() } } }
            .getOrNull()
    }
}

@Composable
fun ReaderPage() {
    val n = nav
    val st = browser
    val tab = st.activeTab ?: return
    var size by rememberSaveable { mutableIntStateOf(18) }
    var loose by rememberSaveable { mutableStateOf(true) }
    var article by remember(tab.id, tab.url) { mutableStateOf<Article?>(null) }
    var loading by remember(tab.id, tab.url) { mutableStateOf(true) }
    LaunchedEffect(tab.id, tab.url, tab.isLoading) {
        if (!tab.isLoading) {
            article = readArticle(n.vm, tab)
            loading = false
        }
    }
    Column(Modifier.fillMaxSize().background(pal.sheet)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
            Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Tap(G.ARROW_LEFT, "返回网页", click = n::back)
            Label("阅读模式", bold = true)
            Tap(G.ELLIPSIS, "更多") { n.show(Sheet.TOOLS) }
        }
        Rule()
        val content = article
        Box(Modifier.weight(1f)) {
            if (content == null) Empty(if (loading) "正在提取正文…" else "此页暂无可读正文，请返回原网页")
            else Content(content, tab, size, loose)
        }
        Row(Modifier.padding(14.dp).fillMaxWidth().glass(30, true).height(60.dp),
            Arrangement.SpaceEvenly, Alignment.CenterVertically) {
            Tap(G.MINUS, "减小字号", enabled = size > 14) { size-- }
            Label("$size 号", 14)
            Tap(G.PLUS, "增大字号", enabled = size < 30) { size++ }
            Chip(if (loose) "宽行距" else "窄行距", false, icon = G.ALIGN_JUSTIFY, padding = 4) { loose = !loose }
            Tap(G.MOON, "切换明暗") {
                val mode = if (st.theme.isDark) LucentThemeId.ALABASTER else LucentThemeId.GRAPHITE
                n.vm.updateConfig { it.copy(themeId = mode.id) }
            }
        }
    }
}

@Composable
private fun Content(article: Article, tab: BrowserTab, size: Int, loose: Boolean) {
    val image = remember(article) {
        if (article.cover.isBlank()) null else runCatching {
            val bytes = Base64.decode(article.cover, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }.getOrNull()
    }
    LazyColumn(contentPadding = PaddingValues(horizontal = 23.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(17.dp)) {
        item { Text(article.title, fontFamily = FontFamily.Serif, fontSize = 29.sp, lineHeight = 39.sp, fontWeight = FontWeight.Bold) }
        val minutes = (article.parts.sumOf { it.text.length } / 450).coerceAtLeast(1)
        item { Label(webHost(tab.url) + "  ·  $minutes 分钟阅读", 13, pal.textMuted) }
        if (image != null) item { Image(image, null, Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp))) }
        itemsIndexed(article.parts) { _, part ->
            Text(part.text, fontSize = (if (part.heading) size + 4 else size).sp,
                fontWeight = if (part.heading) FontWeight.Bold else FontWeight.Normal,
                lineHeight = (size * if (loose) 1.85 else 1.55).sp)
        }
    }
}
