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
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.format.Formatter
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.*

@Composable
fun Downloads(term: String) {
    val n = nav
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var files by remember { mutableStateOf<List<DownloadRow>?>(null) }
    var error by remember { mutableStateOf(false) }
    LaunchedEffect(context) {
        while (isActive) {
            try {
                files = downloads(context)
                error = false
            } catch (failure: Exception) {
                if (failure is CancellationException) throw failure
                error = true
            }
            delay(1400)
        }
    }
    val shown = files.orEmpty().filter { it.title.contains(term, true) }
    val groups = shown.groupBy { it.status == TransferStatus.COMPLETE }
    LazyColumn(contentPadding = PaddingValues(bottom = 20.dp)) {
        if (error) item { Empty("无法读取下载记录") }
        else if (files != null && shown.isEmpty()) item { Empty(if (term.isBlank()) "还没有下载文件" else "找不到这个文件") }
        for (done in listOf(false, true)) {
            val rows = groups[done] ?: continue
            item { Section((if (done) "已完成" else "下载中") + " · " + rows.size) }
            itemsIndexed(rows, key = { _, row -> row.key }) { index, row ->
                DownloadCell(row, index, rows.size) {
                    if (done || !row.managed) openDownload(context, row, n.vm)
                    else if (Build.VERSION.SDK_INT >= 29) scope.launch {
                        try {
                            withContext(Dispatchers.IO) { FileTransfer.toggle(context, row) }
                            files = downloads(context)
                        } catch (failure: Exception) {
                            if (failure is CancellationException) throw failure
                            n.vm.showToast("无法切换下载状态")
                        }
                    }
                }
            }
        }
        item { Choice(G.FOLDER_OPEN, "打开系统下载目录", end = { Symbol(G.ARROW_UP_RIGHT, 17) }) {
            openDownload(context, null, n.vm)
        } }
    }
}

@Composable
private fun DownloadCell(row: DownloadRow, index: Int, count: Int, click: () -> Unit) {
    val context = LocalContext.current
    val done = row.status == TransferStatus.COMPLETE
    val retry = row.status == TransferStatus.PAUSED || row.status == TransferStatus.FAILED
    val icon = when {
        row.mime.startsWith("image/") -> G.IMAGE
        row.title.endsWith("zip", true) -> G.ARCHIVE
        else -> G.FILE_TEXT
    }
    val top = if (index == 0) 21.dp else 0.dp
    val bottom = if (index == count - 1) 21.dp else 0.dp
    val size = Formatter.formatShortFileSize(context, row.bytes.coerceAtLeast(0L))
    val total = if (row.total <= 0) "" else " / " + Formatter.formatShortFileSize(context, row.total)
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(top, top, bottom, bottom)).background(pal.glassSurface)
        .clickable(onClick = click).padding(start = 15.dp, top = 16.dp, bottom = 16.dp, end = 6.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Symbol(icon, 25)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Label(row.title, bold = true)
            Label(if (done) size + " · " + relative(row.time) else size + total + " · " + row.status.label, 12, pal.textMuted)
            if (!done && row.total > 0L) LinearProgressIndicator(
                progress = { (row.bytes.toFloat() / row.total).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth().padding(top = 7.dp), color = pal.tint, trackColor = pal.borderHairline)
        }
        when {
            done || !row.managed -> Tap(G.EXTERNAL_LINK, if (done) "打开文件" else "在系统中查看", 18, click = click)
            retry -> Tap(G.PLAY, "继续下载", 18, click = click)
            else -> Tap(G.PAUSE, "暂停下载", 18, click = click)
        }
    }
}

private fun openDownload(context: Context, row: DownloadRow?, vm: BrowserViewModel) {
    val intent = if (row?.uri == null) Intent(DownloadManager.ACTION_VIEW_DOWNLOADS) else
        Intent(Intent.ACTION_VIEW).setDataAndType(row.uri, row.mime.ifBlank { "*/*" })
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    runCatching { context.startActivity(intent) }.onFailure { vm.showToast("没有可以打开此文件的应用") }
}
