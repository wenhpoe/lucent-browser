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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Summarize
import androidx.compose.material.icons.rounded.Translate
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.data.AiConfig
import com.lucent.browser.state.BrowserUiState
import com.lucent.browser.state.BrowserViewModel

@Composable
fun AiDrawerSheet(
    state: BrowserUiState,
    vm: BrowserViewModel,
    onDismiss: () -> Unit
) {
    val pal = LocalLucentPalette.current
    var prompt by remember { mutableStateOf("") }
    var showConfig by remember { mutableStateOf(state.config.ai.apiKey.isBlank()) }

    var provider by remember(state.config.ai.provider) { mutableStateOf(state.config.ai.provider) }
    var apiKey by remember(state.config.ai.apiKey) { mutableStateOf(state.config.ai.apiKey) }
    var baseUrl by remember(state.config.ai.baseUrl) { mutableStateOf(state.config.ai.baseUrl) }
    var model by remember(state.config.ai.model) { mutableStateOf(state.config.ai.model) }

    val listState = rememberLazyListState()
    LaunchedEffect(state.aiMessages.size, state.aiMessages.lastOrNull()?.content?.length) {
        if (state.aiMessages.isNotEmpty()) {
            listState.animateScrollToItem(state.aiMessages.lastIndex)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 640.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = pal.tint, modifier = Modifier.size(20.dp))
                Column {
                    Text("Lucent AI 助手", fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold, color = pal.textPrimary)
                    Text("${state.config.ai.model.ifBlank { "deepseek-chat" }} · 网页阅读与双语翻译", fontSize = 11.sp, color = pal.textMuted)
                }
            }
            Row {
                IconButton(onClick = { vm.clearAiChat() }) {
                    Icon(Icons.Rounded.DeleteSweep, contentDescription = "清空对话", tint = pal.textMuted)
                }
                IconButton(onClick = { showConfig = !showConfig }) {
                    Icon(Icons.Rounded.Settings, contentDescription = "AI 配置", tint = if (showConfig) pal.tint else pal.textMuted)
                }
            }
        }

        // Quick Action Pills
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            SmallPillButton(
                icon = Icons.Rounded.Summarize,
                label = "总结当前网页",
                accent = true,
                onClick = { vm.summarizeActivePage() }
            )
            SmallPillButton(
                icon = Icons.Rounded.Translate,
                label = if (state.activeTab?.bilingualTranslated == true) "关闭双语翻译" else "双语对照翻译",
                onClick = {
                    vm.toggleBilingualTranslateActive()
                    onDismiss()
                }
            )
        }

        if (showConfig) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(pal.glassSubtle)
                    .border(1.dp, pal.borderHairline, RoundedCornerShape(14.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        Triple("deepseek", "DeepSeek", "https://api.deepseek.com/v1" to "deepseek-chat"),
                        Triple("openai", "OpenAI / 兼容", "https://api.openai.com/v1" to "gpt-4o-mini")
                    ).forEach { (id, label, defaults) ->
                        val sel = provider == id
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (sel) pal.tintSoft else pal.glassElevated)
                                .border(1.dp, if (sel) pal.tint else pal.borderHairline, RoundedCornerShape(10.dp))
                                .clickable {
                                    provider = id
                                    baseUrl = defaults.first
                                    model = defaults.second
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp)
                        ) {
                            Text(label, fontSize = 12.sp, color = if (sel) pal.tint else pal.textSecondary)
                        }
                    }
                }
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text("API Key") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = baseUrl,
                        onValueChange = { baseUrl = it },
                        label = { Text("Base URL") },
                        singleLine = true,
                        modifier = Modifier.weight(1.3f)
                    )
                    OutlinedTextField(
                        value = model,
                        onValueChange = { model = it },
                        label = { Text("模型") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                Button(
                    onClick = {
                        vm.updateAiConfig(AiConfig(provider, apiKey.trim(), baseUrl.trim(), model.trim()))
                        showConfig = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = pal.ctaBg, contentColor = pal.ctaFg),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("保存模型配置")
                }
            }
        }

        // Chat Messages
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f, fill = false)
                .heightIn(min = 180.dp, max = 340.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (state.aiMessages.isEmpty()) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 28.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "直接提问，或点上方「总结当前网页 / 双语对照翻译」",
                            fontSize = 12.5.sp,
                            color = pal.textMuted
                        )
                    }
                }
            } else {
                items(state.aiMessages, key = { it.id }) { msg ->
                    val isUser = msg.role == "user"
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = if (isUser) Alignment.CenterEnd else Alignment.CenterStart
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth(0.9f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (isUser) pal.tintSoft else pal.glassSubtle)
                                .border(
                                    1.dp,
                                    if (isUser) pal.tint.copy(alpha = 0.35f) else pal.borderHairline,
                                    RoundedCornerShape(14.dp)
                                )
                                .padding(horizontal = 12.dp, vertical = 9.dp)
                        ) {
                            Text(
                                text = msg.content.ifBlank { "思考中..." },
                                fontSize = 13.sp,
                                lineHeight = 20.sp,
                                color = pal.textPrimary
                            )
                        }
                    }
                }
            }
        }

        // Attach current page toggle + Composer
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text("附带当前网页正文作为上下文", fontSize = 12.sp, color = pal.textSecondary)
            Switch(checked = state.aiAttachPage, onCheckedChange = { vm.setAiAttachPage(it) })
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = prompt,
                onValueChange = { prompt = it },
                placeholder = { Text("向 Lucent AI 提问...") },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
            IconButton(
                onClick = {
                    val q = prompt
                    prompt = ""
                    vm.sendAiMessage(q)
                },
                enabled = !state.isAiStreaming && prompt.isNotBlank()
            ) {
                Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "发送", tint = pal.tint)
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}
