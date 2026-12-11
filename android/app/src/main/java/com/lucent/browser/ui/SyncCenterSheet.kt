package com.lucent.browser.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudSync
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.LaptopMac
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.data.TabGroupColor
import com.lucent.browser.state.BrowserUiState
import com.lucent.browser.state.BrowserViewModel

@Composable
fun SyncCenterSheet(
    state: BrowserUiState,
    vm: BrowserViewModel,
    onDismiss: () -> Unit
) {
    val pal = LocalLucentPalette.current
    val cfg = state.config
    var activeTab by remember { mutableStateOf(0) } // 0: 设备与同步, 1: 同步密码库, 2: 同步书签
    var loginTab by remember { mutableStateOf(0) } // 0: Device Flow, 1: Token
    var clientIdInput by remember(cfg.githubOAuthClientId) { mutableStateOf(cfg.githubOAuthClientId) }
    var tokenInput by remember { mutableStateOf("") }
    var customRepoInput by remember(cfg.githubRepo) { mutableStateOf(cfg.githubRepo) }
    var passInput by remember(cfg.syncPassphrase) { mutableStateOf(cfg.syncPassphrase) }
    var showPass by remember { mutableStateOf(false) }
    var deviceNameInput by remember(cfg.deviceName) { mutableStateOf(cfg.deviceName) }
    var expandedDeviceId by remember { mutableStateOf<String?>(null) }
    var passwordQuery by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 660.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Header + Top Sub-tabs
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column {
                Text("GitHub 云同步与跨设备发标签", fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textPrimary)
                Text("与 Windows / MacBook 端 v1.2.4+ 100% 互通", fontSize = 11.sp, color = pal.textMuted)
            }
            if (state.isSyncing) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = pal.tint)
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                0 to "设备与同步",
                1 to "密码库 (${state.syncedPasswords.size})",
                2 to "书签 (${state.bookmarks.size})"
            ).forEach { (idx, title) ->
                val selected = activeTab == idx
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (selected) pal.tintSoft else pal.glassSubtle)
                        .border(1.dp, if (selected) pal.tint.copy(alpha = 0.5f) else pal.borderHairline, RoundedCornerShape(12.dp))
                        .clickable { activeTab = idx }
                        .padding(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Text(
                        text = title,
                        fontSize = 12.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (selected) pal.tint else pal.textSecondary
                    )
                }
            }
        }

        if (activeTab == 0) {
            LazyColumn(
                modifier = Modifier.weight(1f, fill = false),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // 1. Account Card
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(pal.glassSubtle)
                            .border(1.dp, pal.borderHairline, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (state.isGithubSignedIn && cfg.githubUser != null) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .size(36.dp)
                                            .clip(CircleShape)
                                            .background(pal.tintSoft),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Rounded.CloudDone, contentDescription = null, tint = pal.tint, modifier = Modifier.size(20.dp))
                                    }
                                    Column {
                                        Text(
                                            text = "${cfg.githubUser.name} (@${cfg.githubUser.login})",
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = pal.textPrimary
                                        )
                                        Text(
                                            text = "🔒 ${cfg.githubRepo}",
                                            fontSize = 11.sp,
                                            fontFamily = FontFamily.Monospace,
                                            color = pal.textMuted
                                        )
                                    }
                                }
                                IconButton(onClick = { vm.logoutGithub() }) {
                                    Icon(Icons.Rounded.Logout, contentDescription = "退出登录", tint = pal.textMuted)
                                }
                            }

                            OutlinedTextField(
                                value = deviceNameInput,
                                onValueChange = { deviceNameInput = it },
                                label = { Text("本机名称") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                trailingIcon = {
                                    TextButton(onClick = {
                                        vm.updateConfig { it.copy(deviceName = deviceNameInput.trim().ifBlank { it.deviceName }) }
                                        vm.showToast("已保存设备名")
                                    }) { Text("保存") }
                                }
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = {
                                        vm.updateConfig {
                                            it.copy(
                                                syncPassphrase = passInput,
                                                deviceName = deviceNameInput.trim().ifBlank { it.deviceName }
                                            )
                                        }
                                        vm.syncNow(silent = false)
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = pal.ctaBg, contentColor = pal.ctaFg),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Icon(Icons.Rounded.CloudSync, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.size(6.dp))
                                    Text("立即全量同步", fontSize = 12.5.sp)
                                }
                                SmallPillButton(
                                    icon = Icons.Rounded.Download,
                                    label = "检查推送",
                                    onClick = { vm.checkHandoffNow() }
                                )
                            }
                        } else {
                            // Signed-out login tabs
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf(0 to "设备流登录 (推荐)", 1 to "Token 快速登录").forEach { (idx, lbl) ->
                                    val sel = loginTab == idx
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (sel) pal.tintSoft else Color.Transparent)
                                            .border(1.dp, if (sel) pal.tint else pal.borderHairline, RoundedCornerShape(10.dp))
                                            .clickable { loginTab = idx }
                                            .padding(horizontal = 10.dp, vertical = 5.dp)
                                    ) {
                                        Text(lbl, fontSize = 11.5.sp, color = if (sel) pal.tint else pal.textSecondary)
                                    }
                                }
                            }

                            if (loginTab == 0) {
                                if (state.authState.status == "pending" && !state.authState.userCode.isNullOrBlank()) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(pal.tintSoft)
                                            .padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text("请在打开的 GitHub 授权页输入 8 位授权码：", fontSize = 12.sp, color = pal.tint)
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            Text(
                                                text = state.authState.userCode,
                                                fontSize = 22.sp,
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                color = pal.textPrimary
                                            )
                                            SmallPillButton(
                                                icon = Icons.Rounded.ContentCopy,
                                                label = "复制",
                                                onClick = { vm.copyText("授权码", state.authState.userCode) }
                                            )
                                            TextButton(onClick = { vm.cancelGithubDeviceLogin() }) { Text("取消") }
                                        }
                                    }
                                } else {
                                    OutlinedTextField(
                                        value = clientIdInput,
                                        onValueChange = { clientIdInput = it },
                                        label = { Text("GitHub OAuth Client ID") },
                                        placeholder = { Text("例如 Ov23li...") },
                                        singleLine = true,
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Button(
                                        onClick = { vm.startGithubDeviceLogin(clientIdInput) },
                                        colors = ButtonDefaults.buttonColors(containerColor = pal.ctaBg, contentColor = pal.ctaFg),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text("使用 GitHub 设备流登录")
                                    }
                                }
                            } else {
                                OutlinedTextField(
                                    value = tokenInput,
                                    onValueChange = { tokenInput = it },
                                    label = { Text("GitHub Token (repo + read:user)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = customRepoInput,
                                    onValueChange = { customRepoInput = it },
                                    label = { Text("私有同步库（留空自动建 用户名/lucent-browser-sync）") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    TextButton(onClick = {
                                        vm.createTab(
                                            "https://github.com/settings/tokens/new?description=Lucent+Browser+Sync&scopes=repo,read:user",
                                            activate = true
                                        )
                                        onDismiss()
                                    }) { Text("去 GitHub 一键生成 Token") }
                                    Button(
                                        onClick = { vm.loginWithGithubToken(tokenInput, customRepoInput) },
                                        colors = ButtonDefaults.buttonColors(containerColor = pal.ctaBg, contentColor = pal.ctaFg)
                                    ) { Text("验证并登录") }
                                }
                            }
                        }
                    }
                }

                // 2. Mode A E2EE Passphrase & Auto-Silent Handoff Card
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(pal.glassSubtle)
                            .border(1.dp, pal.borderHairline, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Lock, contentDescription = null, tint = pal.tint, modifier = Modifier.size(16.dp))
                            Text("模式 A 端到端加密口令 (AES-256-GCM)", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = pal.textPrimary)
                        }
                        OutlinedTextField(
                            value = passInput,
                            onValueChange = { passInput = it },
                            placeholder = { Text("与电脑端填写完全一致的加密口令...") },
                            singleLine = true,
                            visualTransformation = if (showPass) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                Row {
                                    IconButton(onClick = { showPass = !showPass }) {
                                        Icon(if (showPass) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, contentDescription = null)
                                    }
                                    TextButton(onClick = {
                                        vm.updateConfig { it.copy(syncPassphrase = passInput) }
                                        vm.showToast("端到端加密口令已保存")
                                    }) { Text("保存") }
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("自动静默接收电脑推送并新建空间", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = pal.textPrimary)
                                Text("零配额 ETag 轮询 · 后台休眠还原全部分组与标签", fontSize = 10.5.sp, color = pal.textMuted)
                            }
                            Switch(
                                checked = cfg.autoReceiveHandoff,
                                onCheckedChange = { checked -> vm.updateConfig { it.copy(autoReceiveHandoff = checked) } }
                            )
                        }
                        if (!cfg.lastSyncError.isNullOrBlank()) {
                            Text("提示：${cfg.lastSyncError}", fontSize = 11.5.sp, color = Color(0xFFF43F5E))
                        }
                    }
                }

                // 3. Synced Devices & Send / Pull Controls
                val peers = state.devices.filter { it.deviceId != cfg.deviceId }
                if (state.isGithubSignedIn) {
                    item {
                        Text(
                            text = "已配对的其他设备（${peers.size} 台）",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = pal.textPrimary,
                            modifier = Modifier.padding(top = 4.dp)
                        )
                    }
                    if (peers.isEmpty()) {
                        item {
                            Text(
                                text = "暂未发现其他设备。请先点上方「立即全量同步」，并在电脑端登录同一 GitHub 与加密口令同步一次。",
                                fontSize = 12.sp,
                                color = pal.textMuted,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(pal.glassSubtle)
                                    .padding(12.dp)
                            )
                        }
                    } else {
                        items(peers, key = { it.deviceId }) { dev ->
                            val expanded = expandedDeviceId == dev.deviceId
                            val icon = when (dev.platform) {
                                "darwin" -> Icons.Rounded.LaptopMac
                                "android" -> Icons.Rounded.PhoneAndroid
                                else -> Icons.Rounded.Computer
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(pal.glassSubtle)
                                    .border(1.dp, pal.borderHairline, RoundedCornerShape(16.dp))
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                                        Icon(icon, contentDescription = null, tint = pal.tint, modifier = Modifier.size(20.dp))
                                        Column {
                                            Text(dev.deviceName, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textPrimary)
                                            Text("${dev.spaceCount} 空间 · ${dev.groupCount} 分组 · ${dev.tabCount} 标签页", fontSize = 11.sp, color = pal.textMuted)
                                        }
                                    }
                                    IconButton(onClick = { expandedDeviceId = if (expanded) null else dev.deviceId }) {
                                        Icon(if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, contentDescription = null, tint = pal.textSecondary)
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    SmallPillButton(
                                        icon = Icons.Rounded.Send,
                                        label = "发全部标签给它",
                                        accent = true,
                                        onClick = { vm.sendTabsToDevice(dev.deviceId, "all") }
                                    )
                                    SmallPillButton(
                                        icon = Icons.Rounded.Send,
                                        label = "仅当前页",
                                        onClick = { vm.sendTabsToDevice(dev.deviceId, "tab") }
                                    )
                                    SmallPillButton(
                                        icon = Icons.Rounded.Download,
                                        label = "拉取全部",
                                        onClick = {
                                            vm.pullDeviceSession(dev)
                                            onDismiss()
                                        }
                                    )
                                }

                                if (expanded) {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        if (dev.session.tabGroups.isNotEmpty()) {
                                            dev.session.tabGroups.forEach { g ->
                                                val c = Color(TabGroupColor.fromId(g.color).argb)
                                                val cnt = dev.session.tabs.count { it.groupId == g.id }
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clip(RoundedCornerShape(10.dp))
                                                        .background(c.copy(alpha = 0.14f))
                                                        .clickable {
                                                            vm.pullDeviceSession(dev, groupId = g.id)
                                                            onDismiss()
                                                        }
                                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween
                                                ) {
                                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                        Box(Modifier.size(8.dp).clip(CircleShape).background(c))
                                                        Text("分组：${g.name} ($cnt 页)", fontSize = 12.sp, color = pal.textPrimary)
                                                    }
                                                    Text("整组打开", fontSize = 11.sp, color = pal.tint)
                                                }
                                            }
                                        }
                                        dev.session.tabs.take(25).forEach { t ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .clickable {
                                                        vm.pullDeviceSession(dev, openUrlOnly = t.url)
                                                        onDismiss()
                                                    }
                                                    .padding(horizontal = 8.dp, vertical = 5.dp),
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text(
                                                    text = t.title.ifBlank { t.url },
                                                    fontSize = 12.sp,
                                                    color = pal.textSecondary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else if (activeTab == 1) {
            // Synced Password Vault from Desktop
            OutlinedTextField(
                value = passwordQuery,
                onValueChange = { passwordQuery = it },
                placeholder = { Text("搜索网站或用户名...") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            val filtered = state.syncedPasswords.filter {
                passwordQuery.isBlank() ||
                    it.origin.contains(passwordQuery, true) ||
                    it.title.contains(passwordQuery, true) ||
                    it.username.contains(passwordQuery, true)
            }
            if (filtered.isEmpty()) {
                Text(
                    text = "暂无同步密码。在电脑端解锁密码库后点一次同步，再在手机点「立即全量同步」即可安全解密查看。",
                    fontSize = 12.sp,
                    color = pal.textMuted,
                    modifier = Modifier.padding(vertical = 16.dp)
                )
            } else {
                LazyColumn(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(filtered, key = { it.id }) { pw ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(pal.glassSubtle)
                                .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(pw.title, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = pal.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(pw.username.ifBlank { pw.origin }, fontSize = 11.5.sp, color = pal.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                SmallPillButton(Icons.Rounded.ContentCopy, "账号") { vm.copyText("账号", pw.username) }
                                SmallPillButton(Icons.Rounded.Key, "密码", accent = true) { vm.copyText("密码", pw.password) }
                            }
                        }
                    }
                }
            }
        } else {
            // Synced Bookmarks
            if (state.bookmarks.isEmpty()) {
                Text("暂无收藏书签。", fontSize = 12.sp, color = pal.textMuted, modifier = Modifier.padding(vertical = 16.dp))
            } else {
                LazyColumn(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(state.bookmarks, key = { it.id }) { bm ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(pal.glassSubtle)
                                .clickable {
                                    vm.createTab(bm.url, activate = true)
                                    onDismiss()
                                }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Rounded.Bookmark, contentDescription = null, tint = pal.tint, modifier = Modifier.size(16.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(bm.title, fontSize = 13.sp, color = pal.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${bm.folder} · ${bm.url.removePrefix("https://")}", fontSize = 11.sp, color = pal.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}
