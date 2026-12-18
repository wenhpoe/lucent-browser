package com.lucent.browser.ui

import android.content.ActivityNotFoundException
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lucent.browser.update.Offer
import com.lucent.browser.update.Step
import com.lucent.browser.update.UpdateInstaller
import com.lucent.browser.update.releaseNotes
import kotlinx.coroutines.launch

@Composable
internal fun UpgradeSheet() {
    val n = nav
    val status by n.updates.status.collectAsStateWithLifecycle()
    val offer = status as? Offer
    if (offer == null) {
        LaunchedEffect(n) { n.dismiss() }
        return
    }
    SheetTitle("Lucent " + offer.release.version, "当前版本 " + n.updates.version) { LucentMark(47) }
    Changes(offer.release.notes)
    when {
        offer.step == Step.OFFER -> OfferActions(offer)
        offer.hasProgress -> DownloadActions(offer)
        else -> InstallActions(offer)
    }
}

@Composable
private fun Changes(notes: String) {
    val height = LocalConfiguration.current.screenHeightDp
    val compact = height <= 730
    val lines = remember(notes) { releaseNotes(notes) }
    Column(Modifier.fillMaxWidth().padding(horizontal = if (compact) 0.dp else 3.dp)
        .padding(top = if (compact) 16.dp else 23.dp, bottom = if (compact) 18.dp else 24.dp)) {
        Label("本次更新", 16, bold = true)
        key(notes) {
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = (height * .25f).dp)) {
                items(lines) { line ->
                    Row(Modifier.padding(top = if (compact) 7.dp else 9.dp)) {
                        Box(Modifier.padding(start = 4.dp, top = 9.dp, end = 11.dp).size(4.dp)
                            .background(pal.tint, CircleShape))
                        Text(line, fontSize = if (compact) 13.5.sp else 14.sp,
                            letterSpacing = (-.15).sp, lineHeight = 22.sp, color = pal.textSecondary)
                    }
                }
            }
        }
    }
}

@Composable
private fun OfferActions(offer: Offer) {
    val n = nav
    MainAction("立即更新 · " + megabytes(offer.release.size), G.DOWNLOAD, click = n.updates::download)
    Row(Modifier.fillMaxWidth().padding(top = 5.dp)) {
        TextAction("跳过此版本", Modifier.weight(1f)) {
            n.dismiss()
            n.updates.postpone(skip = true)
        }
        TextAction("稍后提醒", Modifier.weight(1f), accent = true, click = n::back)
    }
}

@Composable
private fun DownloadActions(offer: Offer) {
    val n = nav
    val title = when (offer.step) {
        Step.WAITING -> "等待下载"
        Step.PAUSED -> "下载已暂停"
        Step.FAILED -> "下载中断"
        else -> "正在下载"
    }
    Rule()
    Column(Modifier.padding(horizontal = 2.dp).padding(top = 17.dp, bottom = 24.dp)) {
        Label(title, 16, bold = true)
        DownloadMeter(offer)
    }
    val paused = offer.step == Step.PAUSED || offer.step == Step.FAILED
    if (paused) MainAction("继续下载", G.PLAY, click = n.updates::download)
    else MainAction("暂停下载", G.PAUSE, click = n.updates::pause)
    TextAction(if (paused) "稍后继续" else "在后台下载", Modifier.fillMaxWidth().padding(top = 8.dp), click = n::back)
}

@Composable
private fun InstallActions(offer: Offer) {
    val n = nav
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    var allowed by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    val ready = offer.step == Step.READY
    val invalid = offer.step == Step.REJECTED
    LifecycleResumeEffect(ready) {
        if (ready) allowed = UpdateInstaller.allowed(context)
        onPauseOrDispose { }
    }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        allowed = UpdateInstaller.allowed(context)
        busy = false
    }
    VerificationMessage(offer.step, allowed)
    when {
        invalid -> MainAction("重新下载", click = n.updates::download)
        ready -> MainAction(if (allowed) "继续安装" else "前往系统设置", enabled = !busy) {
            if (busy) return@MainAction
            busy = true
            scope.launch {
                var launched = false
                try {
                    val intent = if (!allowed || !UpdateInstaller.allowed(context)) UpdateInstaller.settings(context)
                    else {
                        val apk = n.updates.verifyForInstall() ?: return@launch
                        UpdateInstaller.install(context, apk)
                    }
                    if (n.modal != Sheet.UPDATE || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return@launch
                    launcher.launch(intent)
                    launched = true
                } catch (error: ActivityNotFoundException) {
                    n.vm.showToast("未找到系统安装程序或授权设置")
                } catch (error: SecurityException) {
                    n.vm.showToast("系统拒绝了安装请求，请检查安装权限")
                } catch (error: IllegalArgumentException) {
                    n.vm.showToast("安装包无法交给系统，请重试")
                } finally {
                    if (!launched) busy = false
                }
            }
        }
    }
    val later = if (invalid) "关闭" else if (ready) "稍后安装" else "返回浏览"
    TextAction(later, Modifier.fillMaxWidth().padding(top = 8.dp), click = n::back)
}

@Composable
private fun VerificationMessage(step: Step, allowed: Boolean) {
    val invalid = step == Step.REJECTED
    val verifying = step == Step.VERIFYING
    val (title, detail) = when {
        invalid -> "安装包校验失败" to "已删除异常文件，本次更新未安装。"
        verifying -> "正在校验安装包…" to "正在核对安装包的完整性、版本和签名。"
        allowed -> "文件和签名校验通过" to "接下来，请在 Android 系统中确认安装。"
        else -> "文件和签名校验通过" to "请允许 Lucent 安装未知应用，返回后继续安装。"
    }
    val positive = if (pal.isDark) Color(0xff87e8c4) else Color(0xff106d51)
    Rule()
    Column(Modifier.padding(horizontal = 2.dp).padding(top = 17.dp, bottom = 22.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Symbol(if (invalid || verifying) G.SHIELD else G.SHIELD_CHECK, 20, if (invalid) pal.danger else positive)
            Label(title, 16, bold = true)
        }
        Text(detail, Modifier.padding(top = 4.dp), color = pal.textSecondary, fontSize = 14.sp, lineHeight = 22.sp)
    }
}

@Composable
private fun MainAction(title: String, icon: G? = null, enabled: Boolean = true, click: () -> Unit) {
    Action(title, Modifier.fillMaxWidth().heightIn(min = 51.dp), icon, enabled = enabled, textSize = 16, click = click)
}

@Composable
private fun TextAction(title: String, modifier: Modifier, accent: Boolean = false, click: () -> Unit) {
    Box(modifier.heightIn(min = 48.dp).clickable(role = Role.Button, onClick = click), Alignment.Center) {
        Text(title, color = if (accent) pal.tint else pal.textSecondary, fontSize = 14.sp,
            fontWeight = if (accent) FontWeight.SemiBold else FontWeight.Medium)
    }
}
