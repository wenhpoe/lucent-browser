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
import androidx.compose.material3.CircularProgressIndicator

val SyncedDeviceSnapshot.glyph: G get() = when (platform) {
    "android", "ios" -> G.SMARTPHONE
    "darwin" -> G.LAPTOP
    else -> G.MONITOR
}

@Composable
fun DevicesPage() {
    val n = nav
    val st = browser
    val peers = remember(st.devices, st.config.deviceId) { st.peers }
    var expanded by remember(peers.map { it.deviceId }) { mutableStateOf(peers.firstOrNull()?.deviceId) }
    Column(Modifier.fillMaxSize().padding(bottom = 16.dp)) {
        Top("设备与同步") { Tap(G.CIRCLE_USER_ROUND, "账号与同步设置", 24) { n.open(Page.ACCOUNT) } }
        if (!st.isGithubSignedIn) {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 26.dp, vertical = 76.dp),
                horizontalAlignment = Alignment.CenterHorizontally) {
                Symbol(G.MONITOR_SMARTPHONE, 42)
                Spacer(Modifier.height(14.dp))
                Label("在手机上接着看", 22, bold = true)
                Empty("在两台设备上登录同一 GitHub 账号，使用相同的加密口令，就能互发网页和分组。")
                Action("连接 GitHub", Modifier.fillMaxWidth()) { n.open(Page.ACCOUNT) }
            }
        } else {
            LazyColumn(Modifier.weight(1f).padding(horizontal = 18.dp)) {
                item {
                    LocalDevice(st)
                    Section("其他设备 · " + peers.size)
                    if (peers.isEmpty()) Empty("暂无其他设备，请在两端完成加密同步。")
                }
                items(peers, key = { it.deviceId }) { device ->
                    val open = expanded == device.deviceId
                    DeviceCard(device, open) { expanded = if (open) null else device.deviceId }
                    Spacer(Modifier.height(12.dp))
                }
                item { Action("账号与同步设置", Modifier.fillMaxWidth(), G.SLIDERS_HORIZONTAL, false) { n.open(Page.ACCOUNT) } }
            }
            Action("发送本机标签", Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(top = 8.dp),
                G.SEND, enabled = !st.sending) { n.send(Scope.SPACE) }
        }
    }
}

@Composable
private fun LocalDevice(st: BrowserUiState) {
    val n = nav
    val ready = st.config.syncPassphrase.trim().length >= 4
    Row(Modifier.fillMaxWidth().glass().padding(start = 16.dp, top = 15.dp, bottom = 15.dp, end = 7.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Symbol(G.SMARTPHONE, 25)
        Column(Modifier.weight(1f)) {
            Label(st.config.deviceName.ifBlank { "我的手机" }, bold = true)
            val time = st.config.lastSyncedAt?.let { relative(it) + "同步" } ?: "尚未同步"
            Label(if (ready) "端到端加密 · $time" else "请设置加密口令", 12, pal.textMuted)
        }
        if (st.isSyncing) CircularProgressIndicator(Modifier.size(23.dp), strokeWidth = 2.dp)
        else Tap(G.REFRESH_CW, "立即同步", 19) { if (ready) n.vm.syncNow() else n.open(Page.ACCOUNT) }
    }
    st.config.lastSyncError?.let { Text(it, color = pal.danger, fontSize = 13.sp) }
}

@Composable
private fun DeviceCard(device: SyncedDeviceSnapshot, expanded: Boolean, toggle: () -> Unit) {
    val n = nav
    val tabs = remember(device) { device.session.tabs.filter { it.url.isWebPage() } }
    Block {
        Choice(device.glyph, device.deviceName, "${tabs.size} 个标签 · " + relative(device.updatedAt),
            end = { Symbol(if (expanded) G.CHEVRON_UP else G.CHEVRON_DOWN, 17) }, click = toggle)
        if (expanded) {
            if (tabs.isEmpty()) Empty("没有可打开的网页")
            for ((id, rows) in tabs.groupBy { it.groupId }) {
                Rule()
                val group = device.session.tabGroups.find { it.id == id }
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                    Label(group?.name ?: "未分组", 13, bold = true, modifier = Modifier.weight(1f))
                    if (group != null) Chip("整组打开", false, padding = 1, size = 13) {
                        n.vm.pullDeviceSession(device, groupId = group.id)
                        n.open(Page.TABS)
                    }
                }
                rows.forEachIndexed { i, tab ->
                    if (i > 0) Rule()
                    SiteRow(tab.label, tab.url, end = { Symbol(G.ARROW_UP_RIGHT, 17) }) { n.openUrl(tab.url) }
                }
            }
            if (tabs.isNotEmpty()) Choice(G.PANELS_TOP_LEFT, "恢复全部空间与标签") {
                n.vm.pullDeviceSession(device)
                n.browse()
            }
        }
    }
}

@Composable
fun SendSheet() {
    val n = nav
    val st = browser
    val peers = st.peers
    var target by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf(n.scope) }
    val selection = SendSelection(selected, n.tabId)
    val preview = remember(st.tabs, st.tabGroups, st.spaces, selection) { st.handoff(selection) }
    val recipient = peers.find { it.deviceId == target }
    SheetTitle("发送到其他设备")
    if (!st.isGithubSignedIn || st.config.syncPassphrase.trim().length < 4 || peers.isEmpty()) {
        Choice(G.CLOUD, "先连接其他设备", "登录并完成一次加密同步") { n.open(Page.DEVICES) }
        return
    }
    val anchor = st.tabs.find { it.id == n.tabId }
    Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), Arrangement.spacedBy(2.dp)) {
        Scope.entries.forEach { scope ->
            val enabled = when (scope) {
                Scope.PAGE -> anchor?.url?.isWebPage() == true
                Scope.GROUP -> anchor?.groupId != null
                else -> true
            }
            Chip(scope.label, scope == selected, Modifier.weight(1f), enabled = enabled, padding = 0, size = 13) { selected = scope }
        }
    }
    val count = preview?.session?.tabs?.size ?: 0
    Block {
        if (preview == null) Empty("没有可发送的网页")
        else Row(Modifier.fillMaxWidth().heightIn(min = 66.dp), horizontalArrangement = Arrangement.spacedBy(11.dp),
            verticalAlignment = Alignment.CenterVertically) {
            if (selected == Scope.PAGE) {
                val tab = preview.session.tabs.single()
                SiteIcon(tab.url, 40)
                Column(Modifier.weight(1f)) {
                    Label(tab.label, bold = true)
                    Label(webHost(tab.url), 12, pal.textSecondary)
                }
            } else {
                Symbol(G.FOLDERS)
                Label(preview.label, bold = true, modifier = Modifier.weight(1f, fill = false))
                Label("$count 个标签", 13, pal.textSecondary)
            }
        }
    }
    Section("选择接收设备")
    peers.forEach { device ->
        Choice(device.glyph, device.deviceName, "上次同步 · " + relative(device.updatedAt), end = {
            if (device == recipient) Symbol(G.CIRCLE_CHECK, 22, pal.tint)
            else Box(Modifier.size(19.dp).border(1.5.dp, pal.textMuted, CircleShape))
        }) { target = device.deviceId }
    }
    Row(Modifier.padding(top = 16.dp, bottom = 20.dp), horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Symbol(G.LOCK_KEYHOLE, 14, pal.textSecondary)
        Text("加密发送，对方设备将在新空间中打开。", fontSize = 12.sp, color = pal.textSecondary)
    }
    val title = if (recipient == null) "请选择接收设备" else "发送 $count 个标签到 ${recipient.deviceName}"
    Action(title, Modifier.fillMaxWidth(), enabled = recipient != null && count > 0 && !st.sending) {
        recipient?.let { n.vm.sendTabsToDevice(it.deviceId, selection) }
        n.dismiss()
    }
}
