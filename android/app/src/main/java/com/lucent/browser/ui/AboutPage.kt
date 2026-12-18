package com.lucent.browser.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lucent.browser.R
import com.lucent.browser.update.Offer
import com.lucent.browser.update.Step
import com.lucent.browser.update.UpdateStatus
import java.util.Locale
import kotlin.math.roundToInt

@Composable
internal fun LucentMark(size: Int) {
    Image(painterResource(R.drawable.lucent_mark), null, Modifier.size(size.dp))
}

@Composable
internal fun AboutEntry() {
    val n = nav
    val state by n.updates.status.collectAsStateWithLifecycle()
    val label = when ((state as? Offer)?.step) {
        null -> n.updates.version
        Step.OFFER -> "发现新版本"
        else -> "查看更新"
    }
    Block {
        Row(Modifier.fillMaxWidth().heightIn(min = 53.dp).clickable(role = Role.Button) { n.open(Page.ABOUT) },
            verticalAlignment = Alignment.CenterVertically) {
            LucentMark(25)
            Label("关于 Lucent", modifier = Modifier.weight(1f).padding(horizontal = 11.dp))
            Label(label, 13, pal.textMuted)
            Spacer(Modifier.width(5.dp))
            Symbol(G.CHEVRON_RIGHT, 17, pal.textMuted)
        }
    }
}

@Composable
internal fun AboutPage() {
    val session = nav.updates
    val status by session.status.collectAsStateWithLifecycle()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val contentHeight = (maxHeight - 64.dp).coerceAtLeast(0.dp)
        val short = maxHeight <= 730.dp
        val top = if (short) 24.dp else (maxHeight * .09f).coerceIn(32.dp, 94.dp)
        val bottom = if (short) 38.dp else (maxHeight * .10f).coerceIn(46.dp, 92.dp)
        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
            Top("关于 Lucent")
            Column(Modifier.weight(1f).widthIn(max = 540.dp).fillMaxWidth()
                .verticalScroll(rememberScrollState()).heightIn(min = contentHeight)
                .padding(horizontal = 18.dp).padding(bottom = if (short) 18.dp else 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(top))
                LucentMark(88)
                Text("Lucent Browser", Modifier.padding(top = 17.dp), fontSize = 26.sp, lineHeight = 37.sp,
                    fontWeight = FontWeight.SemiBold, letterSpacing = (-.65).sp)
                Label("Android 版 · " + session.version, 14, pal.textSecondary, modifier = Modifier.padding(top = 2.dp))
                Spacer(Modifier.height(bottom))
                UpdateInformation(status)
                Spacer(Modifier.weight(1f))
                AboutActions(status)
            }
        }
    }
}

@Composable
private fun UpdateInformation(status: UpdateStatus) {
    val session = nav.updates
    val automatic by session.automatic.collectAsStateWithLifecycle()
    val (title, detail) = status.feedback(session.debug)
    Column(Modifier.fillMaxWidth().glass().padding(horizontal = 15.dp)) {
        Column(Modifier.fillMaxWidth().padding(vertical = 21.dp)
            .semantics { liveRegion = LiveRegionMode.Polite }) {
            Text(title, fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold)
            Text(detail, Modifier.padding(top = 4.dp), color = pal.textSecondary, fontSize = 14.sp, lineHeight = 22.sp)
            if (status is Offer && status.hasProgress) DownloadMeter(status)
        }
        if (!session.debug) {
            Rule()
            Toggle(G.ROTATE_CW, "自动检查更新", automatic, "启动时检查，每 24 小时最多一次",
                minHeight = 80, change = session::enable)
        }
    }
}

@Composable
private fun AboutActions(status: UpdateStatus) {
    val n = nav
    val debug = n.updates.debug
    val label = when (status) {
        is Offer -> "查看更新"
        UpdateStatus.Checking -> "正在检查…"
        is UpdateStatus.Unavailable -> "重试"
        else -> "检查更新"
    }
    Row(Modifier.padding(top = 34.dp, bottom = 15.dp), horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Symbol(if (debug) G.GITHUB else G.SHIELD_CHECK, 16, pal.textSecondary)
        Text(if (debug) "调试版仅支持手动查询" else "仅在你确认后下载，安装前校验签名",
            color = pal.textSecondary, fontSize = 12.sp, lineHeight = 18.sp)
    }
    Action(label, Modifier.fillMaxWidth().heightIn(min = 51.dp), if (status is Offer) G.ARROW_UP_RIGHT else G.REFRESH_CW,
        enabled = status != UpdateStatus.Checking, textSize = 16) {
        if (status is Offer) n.show(Sheet.UPDATE) else n.updates.manual()
    }
}

internal fun megabytes(bytes: Long): String = String.format(Locale.ROOT, "%.1f MB", bytes / 1_000_000.0)

@Composable
internal fun DownloadMeter(offer: Offer) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        Label(megabytes(offer.received) + " / " + megabytes(offer.release.size), 13, pal.textSecondary)
        Label((offer.fraction * 100).roundToInt().toString() + "%", 15, pal.tint, true)
    }
    Box(Modifier.fillMaxWidth().height(6.dp).background(pal.borderHairline, CircleShape)
        .semantics { progressBarRangeInfo = ProgressBarRangeInfo(offer.fraction, 0f..1f) }) {
        Box(Modifier.fillMaxWidth(offer.fraction).fillMaxHeight().background(pal.tint, CircleShape))
    }
}

private fun UpdateStatus.feedback(debug: Boolean): Pair<String, String> = when (this) {
    UpdateStatus.Idle -> if (debug) "当前为调试版" to "可以查看正式版信息，无法覆盖安装"
        else "检查应用更新" to "查看 GitHub 上发布的正式版本"
    UpdateStatus.Checking -> "正在检查更新…" to "正在获取最新版本信息"
    is UpdateStatus.Current -> "已是最新版本" to (relative(checkedAt) + "检查过")
    is UpdateStatus.Published -> "最新正式版 $version" to "调试版与正式版独立安装，无法覆盖更新"
    is UpdateStatus.Skipped -> "已跳过 $version" to "手动检查仍可查看此版本"
    is UpdateStatus.Unavailable -> "暂时无法检查更新" to
        if (invalid) "无法验证发布信息，请稍后重试" else "请检查网络连接后重试"
    is Offer -> when (step) {
        Step.OFFER -> "发现新版本 ${release.version}" to "查看更新内容和安装包大小"
        Step.WAITING -> "等待下载" to "网络可用时将在后台继续"
        Step.DOWNLOADING -> "正在下载 ${release.version}" to "可在后台继续下载"
        Step.PAUSED -> "下载已暂停" to "已保留下载进度"
        Step.FAILED -> "下载中断" to "请检查网络连接后继续"
        Step.VERIFYING -> "正在校验安装包" to "正在核对文件、版本和签名"
        Step.READY -> "可以安装 ${release.version}" to "安装包已通过校验"
        Step.REJECTED -> "安装包校验失败" to "已移除异常文件，请重新下载"
    }
}
