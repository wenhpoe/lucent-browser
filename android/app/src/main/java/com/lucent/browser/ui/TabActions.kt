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
@Composable
fun TabActions(sheet: Sheet) {
    val n = nav
    val st = browser
    val tab = st.tabs.find { it.id == n.tabId }
    when (sheet) {
        Sheet.NEW_SPACE -> NewSpace()
        Sheet.MANAGE -> ManageSpace()
        Sheet.DELETE_SPACE -> {
            SheetTitle("删除「" + st.activeSpace?.displayName + "」空间？")
            Empty("此空间的 ${st.activeSpaceTabs.size} 个标签也将关闭。其他空间和书签会保留。")
            Action("确认删除", Modifier.fillMaxWidth(), enabled = st.spaces.size > 1) {
                n.vm.deleteSpace(st.activeSpaceId)
                n.dismiss()
            }
            Choice(G.X, "取消", click = n::back)
        }
        else -> if (tab != null) when (sheet) {
            Sheet.TAB -> ManageTab(tab)
            Sheet.GROUP -> GroupPicker(tab)
            Sheet.MOVE -> {
                SheetTitle("移动到空间")
                st.spaces.filter { it.id != tab.spaceId }.forEach { target ->
                    Choice(G.FOLDER, target.displayName) {
                        n.vm.moveTab(tab.id, target.id)
                        n.dismiss()
                    }
                }
                if (st.spaces.size == 1) Empty("请先新建其他空间")
            }
            else -> Unit
        } else SheetTitle("此标签已关闭")
    }
}

@Composable
private fun NewSpace() {
    val n = nav
    val st = browser
    var name by remember { mutableStateOf("") }
    SheetTitle("新建空间")
    Field("空间名称", name) { name = it.take(40) }
    Spacer(Modifier.height(14.dp))
    Action("创建空间", Modifier.fillMaxWidth(), enabled = name.isNotBlank() && st.spaces.none { it.displayName == name.trim() }) {
        n.vm.createSpace(name.trim())
        n.dismiss()
    }
}

@Composable
private fun ManageSpace() {
    val n = nav
    val st = browser
    SheetTitle(st.activeSpace?.displayName ?: "空间")
    Choice(G.FOLDERS, "智能分组", "将同一站点的未分组标签放在一起") {
        n.vm.smartGroup()
        n.dismiss()
    }
    Choice(G.MOON, "休眠后台标签") {
        n.vm.hibernateBackgroundTabs()
        n.dismiss()
    }
    Choice(G.ROTATE_CCW, "最近关闭") { n.library(Shelf.CLOSED) }
    Choice(G.SEND, "发送当前空间") { n.send(Scope.SPACE) }
    Choice(G.PLUS, "新建空间") { n.show(Sheet.NEW_SPACE) }
    if (st.spaces.size > 1) Choice(G.TRASH_2, "删除此空间", danger = true) { n.show(Sheet.DELETE_SPACE) }
}

@Composable
private fun ManageTab(tab: BrowserTab) {
    val n = nav
    val st = browser
    val group = st.tabGroups.find { it.id == tab.groupId }?.name ?: "未分组"
    val space = st.spaces.find { it.id == tab.spaceId }?.displayName.orEmpty()
    SheetTitle("标签操作")
    SiteRow(tab.label, tab.url, "$space · $group") {
        n.vm.switchTab(tab.id)
        n.browse()
    }
    Choice(if (tab.isPinned) G.PIN_OFF else G.PIN, if (tab.isPinned) "取消固定" else "固定标签") {
        n.vm.togglePinned(tab.id)
        n.dismiss()
    }
    Choice(G.FOLDER_INPUT, "移至分组") { n.show(Sheet.GROUP, true) }
    Choice(G.PANELS_TOP_LEFT, "移动到其他空间") { n.show(Sheet.MOVE, true) }
    Choice(G.SEND, "发送到其他设备") { n.send(Scope.PAGE, tab.id) }
    Choice(G.X, "关闭标签", danger = true) {
        n.vm.closeTab(tab.id)
        n.dismiss()
    }
}

@Composable
private fun GroupPicker(tab: BrowserTab) {
    val n = nav
    val st = browser
    val ids = st.tabs.filter { it.spaceId == tab.spaceId }.mapNotNull { it.groupId }.toSet()
    var name by remember { mutableStateOf("") }
    var color by remember { mutableStateOf(TabGroupColor.BLUE) }
    SheetTitle("移至分组")
    for (group in st.tabGroups.filter { it.id in ids }) {
        Choice(G.FOLDER, group.name, end = { if (tab.groupId == group.id) Symbol(G.CHECK) }) {
            n.vm.assignTabToGroup(tab.id, group.id)
            n.dismiss()
        }
    }
    Choice(G.FOLDER_OPEN, "未分组") {
        n.vm.assignTabToGroup(tab.id, null)
        n.dismiss()
    }
    Field("新分组名称", name) { name = it.take(40) }
    Row(Modifier.horizontalScroll(rememberScrollState())) {
        TabGroupColor.entries.forEach { option ->
            Tap(if (color == option) G.CIRCLE_CHECK else G.CIRCLE_PLUS, option.label, tint = Color(option.argb)) { color = option }
        }
    }
    Action("新建分组", Modifier.fillMaxWidth(), enabled = name.isNotBlank()) {
        n.vm.createGroupForTab(tab.id, name, color.id)
        n.dismiss()
    }
}
