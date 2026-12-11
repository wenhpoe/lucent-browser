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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BookmarkAdd
import androidx.compose.material.icons.rounded.BookmarkAdded
import androidx.compose.material.icons.rounded.CloudSync
import androidx.compose.material.icons.rounded.DesktopWindows
import androidx.compose.material.icons.rounded.FindInPage
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.BuildConfig
import com.lucent.browser.data.LucentThemeId
import com.lucent.browser.data.SearchEngine
import com.lucent.browser.state.BrowserUiState
import com.lucent.browser.state.BrowserViewModel

@Composable
fun MenuSettingsSheet(
    state: BrowserUiState,
    vm: BrowserViewModel,
    onOpenSync: () -> Unit,
    onOpenFind: () -> Unit,
    onDismiss: () -> Unit
) {
    val pal = LocalLucentPalette.current
    val activeTab = state.activeTab
    val isBookmarked = activeTab != null && state.bookmarks.any { it.url == activeTab.url }
    val firstPc = state.devices.firstOrNull { it.deviceId != state.config.deviceId }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("工具与设置", fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textPrimary)

        // Quick 2x3 action grid
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ActionTile(
                icon = if (isBookmarked) Icons.Rounded.BookmarkAdded else Icons.Rounded.BookmarkAdd,
                label = if (isBookmarked) "已收藏" else "收藏网页",
                active = isBookmarked,
                modifier = Modifier.weight(1f)
            ) {
                vm.toggleBookmarkActive()
                onDismiss()
            }
            ActionTile(
                icon = Icons.Rounded.Translate,
                label = "双语翻译",
                active = activeTab?.bilingualTranslated == true,
                modifier = Modifier.weight(1f)
            ) {
                vm.toggleBilingualTranslateActive()
                onDismiss()
            }
            ActionTile(
                icon = if (activeTab?.desktopMode == true) Icons.Rounded.PhoneAndroid else Icons.Rounded.DesktopWindows,
                label = if (activeTab?.desktopMode == true) "切移动版" else "桌面版网站",
                active = activeTab?.desktopMode == true,
                modifier = Modifier.weight(1f)
            ) {
                vm.toggleDesktopMode()
                onDismiss()
            }
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ActionTile(
                icon = Icons.Rounded.FindInPage,
                label = "页内查找",
                modifier = Modifier.weight(1f)
            ) {
                onDismiss()
                onOpenFind()
            }
            ActionTile(
                icon = Icons.Rounded.Refresh,
                label = "刷新页面",
                modifier = Modifier.weight(1f)
            ) {
                vm.reloadOrStop()
                onDismiss()
            }
            ActionTile(
                icon = if (firstPc != null) Icons.Rounded.Send else Icons.Rounded.CloudSync,
                label = if (firstPc != null) "发当前页到电脑" else "GitHub 云同步",
                active = state.isGithubSignedIn,
                modifier = Modifier.weight(1f)
            ) {
                if (firstPc != null) {
                    vm.sendTabsToDevice(firstPc.deviceId, "tab")
                    onDismiss()
                } else {
                    onDismiss()
                    onOpenSync()
                }
            }
        }

        // AdBlocker Toggle
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(pal.glassSubtle)
                .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Rounded.Shield, contentDescription = null, tint = pal.tint, modifier = Modifier.size(18.dp))
                Column {
                    Text("内置广告与追踪拦截", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = pal.textPrimary)
                    Text("当前页已拦截 ${activeTab?.blockedCount ?: 0} 次请求", fontSize = 11.sp, color = pal.textMuted)
                }
            }
            Switch(
                checked = state.config.adBlockEnabled,
                onCheckedChange = { enabled -> vm.updateConfig { it.copy(adBlockEnabled = enabled) } }
            )
        }

        // Optical Glass 2.0 Theme Picker
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Optical Glass 2.0 主题", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textSecondary)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LucentThemeId.entries.forEach { t ->
                    val sel = state.theme == t
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (sel) pal.tintSoft else pal.glassSubtle)
                            .border(1.dp, if (sel) pal.tint else pal.borderHairline, RoundedCornerShape(12.dp))
                            .clickable { vm.updateConfig { it.copy(themeId = t.id) } }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = t.label,
                            fontSize = 11.5.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) pal.tint else pal.textPrimary
                        )
                    }
                }
            }
        }

        // Search Engine Picker
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("默认搜索引擎", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textSecondary)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SearchEngine.entries.forEach { se ->
                    val sel = state.searchEngine == se
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (sel) pal.tintSoft else pal.glassSubtle)
                            .border(1.dp, if (sel) pal.tint else pal.borderHairline, RoundedCornerShape(12.dp))
                            .clickable { vm.updateConfig { it.copy(searchEngineId = se.id) } }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = se.label.substringBefore(" "),
                            fontSize = 11.5.sp,
                            color = if (sel) pal.tint else pal.textPrimary
                        )
                    }
                }
            }
        }

        Text(
            text = "Lucent Browser Android v${BuildConfig.VERSION_NAME} · 与桌面端加密同步协议互通",
            fontSize = 11.sp,
            color = pal.textMuted,
            modifier = Modifier.padding(top = 4.dp)
        )
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun ActionTile(
    icon: ImageVector,
    label: String,
    active: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val pal = LocalLucentPalette.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(if (active) pal.tintSoft else pal.glassSubtle)
            .border(1.dp, if (active) pal.tint.copy(alpha = 0.45f) else pal.borderHairline, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Icon(icon, contentDescription = null, tint = if (active) pal.tint else pal.textPrimary, modifier = Modifier.size(20.dp))
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = if (active) pal.tint else pal.textPrimary,
            maxLines = 1
        )
    }
}
