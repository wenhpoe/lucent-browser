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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation

@Composable
fun AiDrawerSheet() {
    val st = browser
    val n = nav
    val vm = n.vm
    val tab = st.activeTab?.takeUnless { it.isNewTab }
    val configured = st.config.ai.apiKey.isNotBlank()
    val send = {
        if (n.draftPrompt.isNotBlank() && !st.isAiStreaming) {
            if (!configured) n.show(Sheet.MODEL, true) else {
                vm.sendAiMessage(n.draftPrompt)
                n.draftPrompt = ""
            }
        }
    }
    SheetTitle("Lucent AI") { Logo() }
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Chip(st.config.ai.model, false, Modifier.weight(1f, false), icon = G.CHEVRON_DOWN, padding = 1) {
            n.show(Sheet.MODEL, true)
        }
        Tap(G.TRASH_2, "清空对话", 18, !st.isAiStreaming, click = vm::clearAiChat)
    }
    Rule()
    if (tab != null && st.aiAttachPage) {
        SiteRow(tab.label, tab.url) { n.dismiss() }
    }
    AiActions(tab, configured)
    if (st.aiMessages.isNotEmpty()) ChatHistory(st.aiMessages)
    else if (!configured) Choice(G.SETTINGS_2, "配置 AI 助手与模型") { n.show(Sheet.MODEL, true) }
    if (tab != null) Toggle(G.FILE_TEXT, "附带当前网页正文", st.aiAttachPage, change = vm::setAiAttachPage)
    Row(verticalAlignment = Alignment.CenterVertically) {
        SearchField(n.draftPrompt, if (st.aiMessages.isEmpty()) "向 Lucent AI 提问…" else "继续追问…",
            Modifier.weight(1f), icon = G.SPARKLES, action = ImeAction.Send, submit = send) { n.draftPrompt = it }
        Tap(G.ARROW_UP, "发送", enabled = n.draftPrompt.isNotBlank() && !st.isAiStreaming, click = send)
    }
}

@Composable
private fun AiActions(tab: BrowserTab?, configured: Boolean) {
    val n = nav
    val st = browser
    val ready = tab != null && st.aiAttachPage && !st.isAiStreaming
    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), Arrangement.spacedBy(6.dp)) {
        Chip("总结本页", true, Modifier.weight(1f), ready, padding = 1, size = 13) {
            if (configured) n.vm.summarizeActivePage() else n.show(Sheet.MODEL, true)
        }
        Chip("双语翻译", false, Modifier.weight(1f), tab != null, padding = 1, size = 13) {
            if (configured) {
                n.vm.toggleBilingualTranslateActive()
                n.dismiss()
            } else n.show(Sheet.MODEL, true)
        }
        Chip("提取要点", false, Modifier.weight(1f), ready, size = 13, padding = 1) {
            n.draftPrompt = "请列出这篇文章的关键要点。"
        }
    }
}

@Composable
private fun ChatHistory(messages: List<AiChatMessage>) {
    val list = rememberLazyListState()
    LaunchedEffect(messages.size, messages.lastOrNull()?.content?.length) {
        if (messages.isNotEmpty() && !list.isScrollInProgress) list.scrollToItem(messages.lastIndex)
    }
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 245.dp), state = list,
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        items(messages, key = { it.id }) { msg ->
            val user = msg.role == "user"
            SelectionContainer {
                Text(msg.content.ifEmpty { "正在生成…" }, Modifier.fillMaxWidth()
                    .glass(18, fill = if (user) pal.tintSoft else pal.glassSurface).padding(15.dp),
                    fontSize = 15.sp, lineHeight = 25.sp, fontWeight = if (user) FontWeight.Medium else FontWeight.Normal)
            }
        }
    }
}

@Composable
fun Field(label: String, text: String, secret: Boolean = false, change: (String) -> Unit) {
    OutlinedTextField(value = text, onValueChange = change, label = { Text(label) }, singleLine = true,
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp), shape = RoundedCornerShape(16.dp),
        visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None)
}

@Composable
fun ModelEditor() {
    val n = nav
    val saved = browser.config.ai
    var config by remember { mutableStateOf(saved) }
    SheetTitle("AI 助手与模型")
    Row {
        Chip("DeepSeek", config.provider == "deepseek") {
            if (config.provider != "deepseek") config = AiConfig()
        }
        Chip("OpenAI / 兼容", config.provider == "openai") {
            if (config.provider != "openai") config = AiConfig("openai", "", "https://api.openai.com/v1", "gpt-4o-mini")
        }
    }
    Field("API Key", config.apiKey, secret = true) { config = config.copy(apiKey = it) }
    Field("Base URL", config.baseUrl) { config = config.copy(baseUrl = it) }
    Field("模型", config.model) { config = config.copy(model = it) }
    Spacer(Modifier.height(12.dp))
    Action("保存模型配置", Modifier.fillMaxWidth(), enabled = config.baseUrl.trim().isWebPage() && config.model.isNotBlank()) {
        val next = config.copy(apiKey = config.apiKey.trim(), baseUrl = config.baseUrl.trim(), model = config.model.trim())
        if (n.vm.updateConfig { it.copy(ai = next) }) n.back()
    }
}
