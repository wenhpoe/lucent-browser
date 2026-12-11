package com.lucent.browser.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.FolderCopy
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.data.BrowserTab
import com.lucent.browser.data.BrowserTabGroup
import com.lucent.browser.data.TabGroupColor
import com.lucent.browser.state.BrowserUiState
import com.lucent.browser.state.BrowserViewModel

@Composable
fun TabDeckSheet(
    state: BrowserUiState,
    vm: BrowserViewModel,
    onDismiss: () -> Unit
) {
    val pal = LocalLucentPalette.current
    var showNewSpaceDialog by remember { mutableStateOf(false) }
    var newSpaceName by remember { mutableStateOf("") }
    var groupingTab by remember { mutableStateOf<BrowserTab?>(null) }
    var newGroupName by remember { mutableStateOf("") }
    var newGroupColor by remember { mutableStateOf(TabGroupColor.BLUE) }

    val spaceTabs = state.activeSpaceTabs
    val usedGroupIds = spaceTabs.mapNotNull { it.groupId }.toSet()
    val spaceGroups = state.tabGroups.filter { usedGroupIds.contains(it.id) }
    val ungroupedTabs = spaceTabs.filter { it.groupId == null || spaceGroups.none { g -> g.id == it.groupId } }
    val remotePcs = state.devices.filter { it.deviceId != state.config.deviceId }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 620.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header row
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column {
                Text(
                    text = "空间与标签总览",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = pal.textPrimary
                )
                Text(
                    text = "${state.spaces.size} 个空间 · ${spaceGroups.size} 个分组 · 当前空间 ${spaceTabs.size} 页",
                    fontSize = 11.5.sp,
                    color = pal.textMuted
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                SmallPillButton(
                    icon = Icons.Rounded.Bedtime,
                    label = "休眠省内存",
                    onClick = { vm.hibernateBackgroundTabs() }
                )
                SmallPillButton(
                    icon = Icons.Rounded.Add,
                    label = "新标签",
                    accent = true,
                    onClick = {
                        vm.createTab("lucent://newtab", activate = true)
                        onDismiss()
                    }
                )
            }
        }

        // Spaces Horizontal Strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            state.spaces.forEach { sp ->
                val isActive = sp.id == state.activeSpaceId
                val cnt = state.tabs.count { it.spaceId == sp.id }
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (isActive) pal.tintSoft else pal.glassSubtle)
                        .border(
                            1.dp,
                            if (isActive) pal.tint.copy(alpha = 0.5f) else pal.borderHairline,
                            RoundedCornerShape(14.dp)
                        )
                        .clickable { vm.switchSpace(sp.id) }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = sp.name,
                        fontSize = 12.5.sp,
                        fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (isActive) pal.tint else pal.textPrimary,
                        maxLines = 1
                    )
                    Text(
                        text = "$cnt",
                        fontSize = 11.sp,
                        color = pal.textMuted
                    )
                    if (isActive && state.spaces.size > 1) {
                        Icon(
                            imageVector = Icons.Rounded.DeleteOutline,
                            contentDescription = "删除空间",
                            tint = pal.textMuted,
                            modifier = Modifier
                                .size(14.dp)
                                .clickable { vm.deleteSpace(sp.id) }
                        )
                    }
                }
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .background(pal.glassSubtle)
                    .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                    .clickable { showNewSpaceDialog = true }
                    .padding(horizontal = 10.dp, vertical = 7.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Rounded.Add, contentDescription = null, tint = pal.textSecondary, modifier = Modifier.size(14.dp))
                    Text("新空间", fontSize = 12.sp, color = pal.textSecondary)
                }
            }
        }

        // Quick PC Handoff shortcut when paired with desktop
        if (remotePcs.isNotEmpty()) {
            val firstPc = remotePcs.first()
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(pal.tintSoft)
                    .border(1.dp, pal.tint.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                    .clickable { vm.sendTabsToDevice(firstPc.deviceId, "all") }
                    .padding(horizontal = 12.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Send, contentDescription = null, tint = pal.tint, modifier = Modifier.size(16.dp))
                    Text(
                        text = "一键发送全部标签与分组到「${firstPc.deviceName}」",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        color = pal.tint,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        // Groups & Tabs List
        LazyColumn(
            modifier = Modifier.weight(1f, fill = false),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Colored TabGroups
            spaceGroups.forEach { grp ->
                val grpTabs = spaceTabs.filter { it.groupId == grp.id }
                val grpColor = Color(TabGroupColor.fromId(grp.color).argb)
                item(key = "grp-${grp.id}") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(grpColor.copy(alpha = 0.14f))
                            .border(1.dp, grpColor.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            .clickable { vm.toggleGroupCollapsed(grp.id) }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(9.dp)
                                    .clip(CircleShape)
                                    .background(grpColor)
                            )
                            Text(
                                text = grp.name,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = pal.textPrimary
                            )
                            Text(
                                text = "${grpTabs.size} 页",
                                fontSize = 11.sp,
                                color = pal.textMuted
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (remotePcs.isNotEmpty()) {
                                Icon(
                                    imageVector = Icons.Rounded.Send,
                                    contentDescription = "发送分组到电脑",
                                    tint = grpColor,
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clickable {
                                            vm.sendTabsToDevice(remotePcs.first().deviceId, "group", grp.id)
                                        }
                                )
                            }
                            Icon(
                                imageVector = if (grp.collapsed) Icons.Rounded.ExpandMore else Icons.Rounded.ExpandLess,
                                contentDescription = null,
                                tint = pal.textSecondary,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
                if (!grp.collapsed) {
                    items(grpTabs, key = { it.id }) { tab ->
                        TabDeckRow(
                            tab = tab,
                            isActive = tab.id == state.activeTabId,
                            accentDot = grpColor,
                            onSelect = {
                                vm.switchTab(tab.id)
                                onDismiss()
                            },
                            onClose = { vm.closeTab(tab.id) },
                            onGroupClick = { groupingTab = tab }
                        )
                    }
                }
            }

            // Ungrouped tabs
            items(ungroupedTabs, key = { it.id }) { tab ->
                TabDeckRow(
                    tab = tab,
                    isActive = tab.id == state.activeTabId,
                    accentDot = null,
                    onSelect = {
                        vm.switchTab(tab.id)
                        onDismiss()
                    },
                    onClose = { vm.closeTab(tab.id) },
                    onGroupClick = { groupingTab = tab }
                )
            }
        }
        Spacer(Modifier.height(6.dp))
    }

    if (showNewSpaceDialog) {
        AlertDialog(
            onDismissRequest = { showNewSpaceDialog = false },
            title = { Text("新建空间") },
            text = {
                OutlinedTextField(
                    value = newSpaceName,
                    onValueChange = { newSpaceName = it },
                    placeholder = { Text("例如：工作 / 资讯 / 购物") },
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.createSpace(newSpaceName)
                    newSpaceName = ""
                    showNewSpaceDialog = false
                }) { Text("创建") }
            },
            dismissButton = {
                TextButton(onClick = { showNewSpaceDialog = false }) { Text("取消") }
            }
        )
    }

    groupingTab?.let { targetTab ->
        AlertDialog(
            onDismissRequest = { groupingTab = null },
            title = { Text("设置标签分组") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (state.tabGroups.isNotEmpty()) {
                        Text("加入已有分组：", fontSize = 12.sp, color = pal.textSecondary)
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            state.tabGroups.forEach { g ->
                                val c = Color(TabGroupColor.fromId(g.color).argb)
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(c.copy(alpha = 0.16f))
                                        .clickable {
                                            vm.assignTabToGroup(targetTab.id, g.id)
                                            groupingTab = null
                                        }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    Box(Modifier.size(8.dp).clip(CircleShape).background(c))
                                    Text(g.name, fontSize = 12.sp)
                                }
                            }
                            if (targetTab.groupId != null) {
                                TextButton(onClick = {
                                    vm.assignTabToGroup(targetTab.id, null)
                                    groupingTab = null
                                }) { Text("移出分组") }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = newGroupName,
                        onValueChange = { newGroupName = it },
                        label = { Text("或新建分组名称") },
                        singleLine = true
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TabGroupColor.entries.forEach { tc ->
                            Box(
                                modifier = Modifier
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .background(Color(tc.argb))
                                    .border(
                                        width = if (newGroupColor == tc) 2.5.dp else 0.dp,
                                        color = pal.textPrimary,
                                        shape = CircleShape
                                    )
                                    .clickable { newGroupColor = tc }
                            )
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.createGroupForTab(targetTab.id, newGroupName, newGroupColor.id)
                    newGroupName = ""
                    groupingTab = null
                }) { Text("新建并加入") }
            },
            dismissButton = {
                TextButton(onClick = { groupingTab = null }) { Text("关闭") }
            }
        )
    }
}

@Composable
private fun TabDeckRow(
    tab: BrowserTab,
    isActive: Boolean,
    accentDot: Color?,
    onSelect: () -> Unit,
    onClose: () -> Unit,
    onGroupClick: () -> Unit
) {
    val pal = LocalLucentPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (isActive) pal.tintSoft else pal.glassSubtle)
            .border(
                1.dp,
                if (isActive) pal.tint.copy(alpha = 0.5f) else pal.borderHairline,
                RoundedCornerShape(14.dp)
            )
            .clickable(onClick = onSelect)
            .padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (accentDot != null) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(accentDot)
            )
            Spacer(Modifier.width(8.dp))
        } else {
            Icon(
                imageVector = Icons.Rounded.Public,
                contentDescription = null,
                tint = if (isActive) pal.tint else pal.textMuted,
                modifier = Modifier.size(16.dp)
            )
            Spacer(Modifier.width(8.dp))
        }

        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = tab.title.ifBlank { tab.url },
                    fontSize = 13.sp,
                    fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
                    color = pal.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false)
                )
                if (tab.isHibernated) {
                    Text(
                        text = "休眠",
                        fontSize = 10.sp,
                        color = pal.tint,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(pal.tintSoft)
                            .padding(horizontal = 5.dp, vertical = 1.dp)
                    )
                }
            }
            Text(
                text = tab.url.removePrefix("https://").removePrefix("http://"),
                fontSize = 11.sp,
                color = pal.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        IconButton(onClick = onGroupClick, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Rounded.FolderCopy, contentDescription = "分组", tint = pal.textMuted, modifier = Modifier.size(16.dp))
        }
        IconButton(onClick = onClose, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Rounded.Close, contentDescription = "关闭", tint = pal.textMuted, modifier = Modifier.size(17.dp))
        }
    }
}

@Composable
fun SmallPillButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    accent: Boolean = false,
    onClick: () -> Unit
) {
    val pal = LocalLucentPalette.current
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(20.dp))
            .background(if (accent) pal.ctaBg else pal.glassSubtle)
            .border(1.dp, if (accent) Color.Transparent else pal.borderHairline, RoundedCornerShape(20.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (accent) pal.ctaFg else pal.textPrimary,
            modifier = Modifier.size(14.dp)
        )
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = if (accent) pal.ctaFg else pal.textPrimary
        )
    }
}
