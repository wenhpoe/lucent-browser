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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton

@Composable
fun SyncCenterSheet() {
    val st = browser
    val n = nav
    var vault by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        Top("账号与同步设置")
        Column(Modifier.padding(horizontal = 18.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (st.isGithubSignedIn) SignedIn(st) else Login(st)
            SyncOptions(st)
            if (st.isGithubSignedIn) Block {
                Choice(G.LOCK_KEYHOLE, "密码库", "${st.syncedPasswords.size} 条记录") { vault = true }
                Rule()
                Choice(G.BOOKMARK, "同步书签") { n.library(Shelf.BOOKS) }
                Rule()
                Choice(G.DOWNLOAD, "检查新收到的标签", click = n.vm::checkHandoffNow)
            }
            st.config.lastSyncError?.let { Text(it, color = pal.danger, fontSize = 14.sp) }
            Spacer(Modifier.height(18.dp))
        }
    }
    if (vault && st.isGithubSignedIn) Vault(st.syncedPasswords) { vault = false }
}

@Composable
private fun SignedIn(st: BrowserUiState) {
    val n = nav
    val config = st.config
    var logout by remember { mutableStateOf(false) }
    var name by remember(config.deviceName) { mutableStateOf(config.deviceName) }
    Block {
        Choice(G.CIRCLE_USER_ROUND, "@" + config.githubUser?.login, config.githubRepo,
            end = { Label("退出登录", 13, pal.danger) }) { logout = true }
        Field("本机名称", name) { name = it }
        Action("保存设备名", Modifier.fillMaxWidth().padding(vertical = 8.dp), enabled = name.isNotBlank()) {
            if (n.vm.updateConfig { it.copy(deviceName = name.trim()) }) n.vm.showToast("已保存设备名")
        }
    }
    if (logout) AlertDialog(onDismissRequest = { logout = false }, title = { Text("退出 GitHub 同步账号？") },
        text = { Text("将保存当前账号的书签和标签，并清除本机网页登录状态。") },
        confirmButton = { TextButton(onClick = {
            n.vm.logoutGithub()
            n.browse()
        }) { Text("确认退出") } }, dismissButton = { TextButton(onClick = { logout = false }) { Text("取消") } })
}

@Composable
private fun Login(st: BrowserUiState) {
    val n = nav
    val vm = n.vm
    var usingToken by remember { mutableStateOf(false) }
    var client by remember { mutableStateOf(st.config.githubOAuthClientId) }
    var token by remember { mutableStateOf("") }
    var repo by remember { mutableStateOf(st.config.githubRepo) }
    Block {
        Row(Modifier.padding(vertical = 8.dp)) {
            Chip("设备授权", !usingToken) { usingToken = false }
            Chip("Token 登录", usingToken) { usingToken = true }
        }
        if (usingToken) {
            Field("GitHub Token (repo + read:user)", token, true) { token = it }
            Field("私有同步库（可选）", repo) { repo = it }
            Choice(G.EXTERNAL_LINK, "前往 GitHub 生成 Token") {
                n.openUrl("https://github.com/settings/tokens/new?description=Lucent+Browser+Sync&scopes=repo,read:user")
            }
            Action("验证并登录", Modifier.fillMaxWidth(), enabled = token.isNotBlank() && !st.isSyncing) {
                vm.loginWithGithubToken(token, repo)
            }
        } else if (st.authState.status == "pending") {
            Choice(G.LINK_2, "复制授权码") { st.authState.userCode?.let { vm.copyText("授权码", it) } }
            Choice(G.EXTERNAL_LINK, "打开授权页面") { st.authState.verificationUri?.let(n::openUrl) }
            Choice(G.X, "取消授权", click = vm::cancelGithubDeviceLogin)
        } else {
            Field("GitHub OAuth Client ID", client) { client = it }
            Action("使用 GitHub 设备授权", Modifier.fillMaxWidth().padding(top = 8.dp), enabled = client.isNotBlank()) {
                vm.startGithubDeviceLogin(client)
            }
            st.authState.error?.let { Text(it, color = pal.danger) }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun SyncOptions(st: BrowserUiState) {
    val vm = nav.vm
    var pass by remember(st.config.syncPassphrase) { mutableStateOf(st.config.syncPassphrase) }
    var reveal by remember { mutableStateOf(false) }
    Block {
        Section("端到端加密口令 · 与其他设备保持一致")
        Field("加密口令（至少 4 位）", pass, !reveal) { pass = it }
        Toggle(G.LOCK_KEYHOLE, "显示口令", reveal) { reveal = it }
        Action(if (st.isGithubSignedIn) "保存并立即同步" else "保存加密口令", Modifier.fillMaxWidth(),
            enabled = pass.trim().length >= 4 && !st.isSyncing) {
            if (vm.updateConfig { it.copy(syncPassphrase = pass.trim()) }) {
                if (st.isGithubSignedIn) vm.syncNow() else vm.showToast("已保存加密口令")
            }
        }
        Toggle(G.DOWNLOAD, "自动接收标签", st.config.autoReceiveHandoff, "在新空间打开，不打断浏览") { on ->
            vm.updateConfig { it.copy(autoReceiveHandoff = on) }
        }
    }
}

@Composable
private fun Vault(entries: List<VaultPasswordEntry>, close: () -> Unit) {
    val vm = nav.vm
    var query by remember { mutableStateOf("") }
    val filtered = entries.filter { item -> listOf(item.origin, item.title, item.username).any { it.contains(query, true) } }
    AlertDialog(onDismissRequest = close, confirmButton = { TextButton(onClick = close) { Text("完成") } },
        title = { Text("密码库") }, text = {
            Column {
                SearchField(query, "搜索网站或用户名") { query = it }
                if (filtered.isEmpty()) Empty("暂无匹配的同步记录")
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(filtered) { pw ->
                        Section(pw.title.ifBlank { pw.origin })
                        Row {
                            Chip("复制账号", false) { vm.copyText("账号", pw.username) }
                            Chip("复制密码", false) { vm.copyText("密码", pw.password) }
                        }
                    }
                }
            }
        })
}
