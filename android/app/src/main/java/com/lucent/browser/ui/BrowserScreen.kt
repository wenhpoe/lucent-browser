package com.lucent.browser.ui

import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudQueue
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.lucent.browser.data.BrowserTab
import com.lucent.browser.state.BrowserUiState
import com.lucent.browser.state.BrowserViewModel

private enum class ActiveSheet { NONE, TABS, SYNC, AI, MENU }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrowserScreen(vm: BrowserViewModel) {
    val state by vm.uiState.collectAsState()
    LaunchedEffect(state.config.lastSyncError) {
        state.config.lastSyncError?.let { vm.showToast(it) }
    }
    var activeSheet by remember { mutableStateOf(ActiveSheet.NONE) }
    var findOpen by remember { mutableStateOf(false) }
    var findQuery by remember { mutableStateOf("") }

    LucentTheme(themeId = state.theme) {
        val pal = LocalLucentPalette.current
        val activeTab = state.activeTab

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(pal.bgCanvas)
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding()
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Optional Find-in-Page bar
                AnimatedVisibility(visible = findOpen) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(pal.glassElevated)
                            .border(0.5.dp, pal.borderHairline)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        BasicTextField(
                            value = findQuery,
                            onValueChange = {
                                findQuery = it
                                vm.findInPage(it)
                            },
                            singleLine = true,
                            textStyle = TextStyle(color = pal.textPrimary, fontSize = 13.5.sp),
                            cursorBrush = SolidColor(pal.tint),
                            decorationBox = { inner ->
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(pal.glassSubtle)
                                        .padding(horizontal = 10.dp, vertical = 7.dp)
                                ) {
                                    if (findQuery.isEmpty()) Text("在页面中查找...", color = pal.textMuted, fontSize = 13.sp)
                                    inner()
                                }
                            },
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(onClick = { vm.findNext(false) }, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Rounded.KeyboardArrowUp, contentDescription = "上一个", tint = pal.textPrimary)
                        }
                        IconButton(onClick = { vm.findNext(true) }, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "下一个", tint = pal.textPrimary)
                        }
                        IconButton(
                            onClick = {
                                findQuery = ""
                                vm.findInPage("")
                                findOpen = false
                            },
                            modifier = Modifier.size(32.dp)
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = "关闭", tint = pal.textMuted)
                        }
                    }
                }

                // Main Content Viewport (Chromium WebView OR Optical Glass NewTab Start Page)
                Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    if (activeTab == null || activeTab.isNewTab) {
                        StartNewTabPage(
                            state = state,
                            onNavigate = { vm.navigateActive(it) },
                            onOpenSync = { activeSheet = ActiveSheet.SYNC },
                            onOpenTabs = { activeSheet = ActiveSheet.TABS }
                        )
                    } else {
                        ActiveWebViewHost(tab = activeTab, vm = vm)
                    }

                    // Floating Toast Pill above bottom bar
                    androidx.compose.animation.AnimatedVisibility(
                        visible = !state.toastMessage.isNullOrBlank(),
                        enter = fadeIn(),
                        exit = fadeOut(),
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 18.dp, vertical = 12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(24.dp))
                                .background(pal.glassElevated)
                                .border(1.dp, pal.borderHairline, RoundedCornerShape(24.dp))
                                .clickable { vm.dismissToast() }
                                .padding(horizontal = 16.dp, vertical = 9.dp)
                        ) {
                            Text(
                                text = state.toastMessage.orEmpty(),
                                fontSize = 12.sp,
                                color = pal.textPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }

                // Ergonomic One-Handed Optical Glass Bottom Dock
                BottomOpticalDock(
                    state = state,
                    vm = vm,
                    onOpenTabs = { activeSheet = ActiveSheet.TABS },
                    onOpenSync = { activeSheet = ActiveSheet.SYNC },
                    onOpenAi = { activeSheet = ActiveSheet.AI },
                    onOpenMenu = { activeSheet = ActiveSheet.MENU }
                )
            }

            // Unified Modal Bottom Sheets
            if (activeSheet != ActiveSheet.NONE) {
                val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
                ModalBottomSheet(
                    onDismissRequest = { activeSheet = ActiveSheet.NONE },
                    sheetState = sheetState,
                    containerColor = pal.glassElevated,
                    contentColor = pal.textPrimary,
                    shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
                ) {
                    when (activeSheet) {
                        ActiveSheet.TABS -> TabDeckSheet(state, vm) { activeSheet = ActiveSheet.NONE }
                        ActiveSheet.SYNC -> SyncCenterSheet(state, vm) { activeSheet = ActiveSheet.NONE }
                        ActiveSheet.AI -> AiDrawerSheet(state, vm) { activeSheet = ActiveSheet.NONE }
                        ActiveSheet.MENU -> MenuSettingsSheet(
                            state = state,
                            vm = vm,
                            onOpenSync = { activeSheet = ActiveSheet.SYNC },
                            onOpenFind = { findOpen = true },
                            onDismiss = { activeSheet = ActiveSheet.NONE }
                        )
                        ActiveSheet.NONE -> Unit
                    }
                }
            }
        }
    }
}

@Composable
private fun ActiveWebViewHost(tab: BrowserTab, vm: BrowserViewModel) {
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            FrameLayout(ctx).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            }
        },
        update = { container ->
            val wv = vm.webViewPool.getOrCreate(tab.id, tab.url, tab.desktopMode)
            if (container.childCount != 1 || container.getChildAt(0) !== wv) {
                container.removeAllViews()
                (wv.parent as? ViewGroup)?.removeView(wv)
                container.addView(wv)
            }
        }
    )
}

@Composable
private fun StartNewTabPage(
    state: BrowserUiState,
    onNavigate: (String) -> Unit,
    onOpenSync: () -> Unit,
    onOpenTabs: () -> Unit
) {
    val pal = LocalLucentPalette.current
    var query by remember { mutableStateOf("") }
    val focusManager = LocalFocusManager.current
    val remotePcs = state.devices.filter { it.deviceId != state.config.deviceId }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(pal.bgGlowA, pal.bgCanvas),
                    center = Offset(180f, 180f),
                    radius = 900f
                )
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 34.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            Spacer(Modifier.height(14.dp))
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "Lucent",
                    fontSize = 34.sp,
                    fontWeight = FontWeight.Bold,
                    color = pal.textPrimary,
                    letterSpacing = (-0.5).sp
                )
                Text(
                    text = "纯净如光 · 跨端同步 AI 浏览器 · ${state.activeSpace?.name ?: "Space"}",
                    fontSize = 13.sp,
                    color = pal.textSecondary
                )
            }

            // Glass Hero Search Pill
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(pal.glassSurface)
                    .border(1.dp, pal.borderHairline, RoundedCornerShape(22.dp))
                    .padding(horizontal = 16.dp, vertical = 13.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(Icons.Rounded.Search, contentDescription = null, tint = pal.tint, modifier = Modifier.size(20.dp))
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    textStyle = TextStyle(color = pal.textPrimary, fontSize = 15.sp),
                    cursorBrush = SolidColor(pal.tint),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = {
                        if (query.isNotBlank()) {
                            focusManager.clearFocus()
                            onNavigate(query)
                        }
                    }),
                    decorationBox = { inner ->
                        if (query.isEmpty()) Text("输入网址或搜索内容...", color = pal.textMuted, fontSize = 14.5.sp)
                        inner()
                    },
                    modifier = Modifier.weight(1f)
                )
            }

            // GitHub Cloud Sync Quick Status Card
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(pal.glassSurface)
                    .border(1.dp, if (state.isGithubSignedIn) pal.tint.copy(alpha = 0.4f) else pal.borderHairline, RoundedCornerShape(18.dp))
                    .clickable(onClick = onOpenSync)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
                    Icon(
                        imageVector = if (state.isGithubSignedIn) Icons.Rounded.CloudDone else Icons.Rounded.CloudQueue,
                        contentDescription = null,
                        tint = pal.tint,
                        modifier = Modifier.size(20.dp)
                    )
                    Column {
                        Text(
                            text = if (state.isGithubSignedIn) "GitHub 云同步已连接 (@${state.config.githubUser?.login})" else "登录 GitHub 与电脑端互发标签页",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = pal.textPrimary
                        )
                        Text(
                            text = if (remotePcs.isNotEmpty()) "已发现 ${remotePcs.size} 台电脑 · 点击发送或拉取分组标签" else "AES-256-GCM 端到端加密同步书签、密码与分组",
                            fontSize = 11.sp,
                            color = pal.textMuted
                        )
                    }
                }
            }

            // Quick Sites
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("常用直达", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textSecondary)
                val quickLinks = listOf(
                    "GitHub" to "https://github.com",
                    "Bing" to "https://www.bing.com",
                    "B站" to "https://m.bilibili.com",
                    "知乎" to "https://www.zhihu.com"
                )
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    quickLinks.forEach { (title, url) ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(pal.glassSurface)
                                .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                                .clickable { onNavigate(url) }
                                .padding(vertical = 12.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(title, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = pal.textPrimary)
                        }
                    }
                }
            }

            // Bookmarks preview
            if (state.bookmarks.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("我的书签", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textSecondary)
                    state.bookmarks.take(6).forEach { bm ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(pal.glassSurface)
                                .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                                .clickable { onNavigate(bm.url) }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Rounded.Bookmark, contentDescription = null, tint = pal.tint, modifier = Modifier.size(15.dp))
                            Text(bm.title, fontSize = 13.sp, color = pal.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }

            // Multi-space pill
            if (state.spaces.size > 1) {
                SmallPillButton(
                    icon = Icons.Rounded.AutoAwesome,
                    label = "切换其他空间 (${state.spaces.size} 个空间 · 共 ${state.tabs.size} 页)",
                    onClick = onOpenTabs
                )
            }
        }
    }
}

@Composable
private fun BottomOpticalDock(
    state: BrowserUiState,
    vm: BrowserViewModel,
    onOpenTabs: () -> Unit,
    onOpenSync: () -> Unit,
    onOpenAi: () -> Unit,
    onOpenMenu: () -> Unit
) {
    val pal = LocalLucentPalette.current
    val tab = state.activeTab
    val focusManager = LocalFocusManager.current
    var isFocused by remember { mutableStateOf(false) }
    var urlInput by remember { mutableStateOf("") }

    val displayUrl = remember(tab?.url, isFocused) {
        val raw = tab?.url.orEmpty()
        if (raw.startsWith("lucent://")) ""
        else if (isFocused) raw
        else raw.removePrefix("https://").removePrefix("http://").removeSuffix("/")
    }

    LaunchedEffect(tab?.id, tab?.url, isFocused) {
        if (!isFocused) urlInput = displayUrl
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(pal.glassSurface)
            .border(0.5.dp, pal.borderHairline)
    ) {
        if (tab?.isLoading == true && tab.progress in 1..99) {
            LinearProgressIndicator(
                progress = { tab.progress / 100f },
                modifier = Modifier.fillMaxWidth().height(2.dp),
                color = pal.tint,
                trackColor = Color.Transparent
            )
        }

        // Floating Omnibox Row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(18.dp))
                    .background(pal.glassSubtle)
                    .border(
                        1.dp,
                        if (isFocused) pal.tint.copy(alpha = 0.6f) else pal.borderHairline,
                        RoundedCornerShape(18.dp)
                    )
                    .padding(horizontal = 12.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = if (state.config.adBlockEnabled) Icons.Rounded.Shield else Icons.Rounded.Search,
                    contentDescription = null,
                    tint = if ((tab?.blockedCount ?: 0) > 0) Color(0xFF10B981) else pal.textMuted,
                    modifier = Modifier.size(16.dp)
                )
                BasicTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    singleLine = true,
                    textStyle = TextStyle(color = pal.textPrimary, fontSize = 13.5.sp),
                    cursorBrush = SolidColor(pal.tint),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = {
                        focusManager.clearFocus()
                        vm.navigateActive(urlInput)
                    }),
                    decorationBox = { inner ->
                        if (urlInput.isEmpty()) Text("搜索或输入网址", color = pal.textMuted, fontSize = 13.5.sp)
                        inner()
                    },
                    modifier = Modifier
                        .weight(1f)
                        .onFocusChanged { f ->
                            isFocused = f.isFocused
                            if (f.isFocused && tab != null && !tab.isNewTab) {
                                urlInput = tab.url
                            }
                        }
                )
                if (tab != null && !tab.isNewTab) {
                    Icon(
                        imageVector = if (tab.isLoading) Icons.Rounded.Close else Icons.Rounded.Refresh,
                        contentDescription = "刷新",
                        tint = pal.textMuted,
                        modifier = Modifier
                            .size(17.dp)
                            .clickable { vm.reloadOrStop() }
                    )
                }
            }
        }

        // Ergonomic Action Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceAround
        ) {
            IconButton(onClick = { vm.goBack() }, enabled = tab?.canGoBack == true) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "后退",
                    tint = if (tab?.canGoBack == true) pal.textPrimary else pal.textMuted.copy(alpha = 0.4f),
                    modifier = Modifier.size(21.dp)
                )
            }
            IconButton(onClick = { vm.goForward() }, enabled = tab?.canGoForward == true) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowForward,
                    contentDescription = "前进",
                    tint = if (tab?.canGoForward == true) pal.textPrimary else pal.textMuted.copy(alpha = 0.4f),
                    modifier = Modifier.size(21.dp)
                )
            }

            // AI Assistant Sparkle Pill
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(16.dp))
                    .background(pal.tintSoft)
                    .border(1.dp, pal.tint.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                    .clickable(onClick = onOpenAi)
                    .padding(horizontal = 12.dp, vertical = 6.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = "AI", tint = pal.tint, modifier = Modifier.size(16.dp))
                    Text("AI", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = pal.tint)
                }
            }

            // Tabs & Spaces Counter Badge
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .border(1.5.dp, pal.textPrimary.copy(alpha = 0.75f), RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenTabs)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "${state.activeSpaceTabs.size}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = pal.textPrimary
                )
            }

            // GitHub Cloud Sync / Handoff Button with green connected dot
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(onClick = onOpenSync)
                    .padding(8.dp)
            ) {
                Icon(
                    imageVector = if (state.isGithubSignedIn) Icons.Rounded.CloudDone else Icons.Rounded.CloudQueue,
                    contentDescription = "云同步",
                    tint = if (state.isGithubSignedIn) pal.tint else pal.textPrimary,
                    modifier = Modifier.size(21.dp)
                )
                if (state.isGithubSignedIn) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(Color(0xFF10B981))
                            .align(Alignment.TopEnd)
                    )
                }
            }

            IconButton(onClick = onOpenMenu) {
                Icon(Icons.Rounded.MoreHoriz, contentDescription = "更多", tint = pal.textPrimary, modifier = Modifier.size(22.dp))
            }
        }
    }
}
