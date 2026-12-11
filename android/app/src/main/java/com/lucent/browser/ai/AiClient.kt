package com.lucent.browser.ai

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.lucent.browser.data.AiChatMessage
import com.lucent.browser.data.AiConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit

/**
 * OpenAI-compatible SSE streaming client (DeepSeek / OpenAI / custom gateways)
 * + bilingual paragraph translation engine with in-memory cache.
 */
class AiClient {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    private val translationCache = LinkedHashMap<String, String>(256, 0.75f, true)

    suspend fun streamChat(
        config: AiConfig,
        systemPrompt: String,
        history: List<AiChatMessage>,
        onDelta: (String) -> Unit
    ): String = withContext(Dispatchers.IO) {
        if (config.apiKey.isBlank()) {
            throw IllegalStateException("请先在 AI 抽屉右上角配置 DeepSeek 或 OpenAI API Key。")
        }
        val base = config.baseUrl.trim().trimEnd('/').ifBlank {
            if (config.provider == "openai") "https://api.openai.com/v1" else "https://api.deepseek.com/v1"
        }
        val endpoint = if (base.endsWith("/chat/completions")) base else "$base/chat/completions"

        val messages = JsonArray().apply {
            add(JsonObject().apply {
                addProperty("role", "system")
                addProperty("content", systemPrompt)
            })
            history.takeLast(14).forEach { msg ->
                add(JsonObject().apply {
                    addProperty("role", msg.role)
                    addProperty("content", msg.content)
                })
            }
        }

        val payload = JsonObject().apply {
            addProperty("model", config.model.ifBlank { "deepseek-chat" })
            add("messages", messages)
            addProperty("stream", true)
            addProperty("temperature", 0.4)
        }

        val req = Request.Builder()
            .url(endpoint)
            .header("Authorization", "Bearer ${config.apiKey.trim()}")
            .header("Content-Type", "application/json")
            .header("Accept", "text/event-stream")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        val acc = StringBuilder()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                val err = resp.body?.string()?.take(240).orEmpty()
                throw IllegalStateException("AI 接口返回 HTTP ${resp.code}: $err")
            }
            val stream = resp.body?.byteStream() ?: return@use
            BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                while (true) {
                    val line = reader.readLine() ?: break
                    if (!line.startsWith("data:")) continue
                    val data = line.removePrefix("data:").trim()
                    if (data.isEmpty() || data == "[DONE]") continue
                    runCatching {
                        val obj = JsonParser.parseString(data).asJsonObject
                        val delta = obj.getAsJsonArray("choices")
                            ?.firstOrNull()?.asJsonObject
                            ?.getAsJsonObject("delta")
                        val token = delta?.get("content")?.takeIf { !it.isJsonNull }?.asString.orEmpty()
                        if (token.isNotEmpty()) {
                            acc.append(token)
                            onDelta(token)
                        }
                    }
                }
            }
        }
        acc.toString()
    }

    suspend fun translateBatch(config: AiConfig, paragraphs: List<String>): List<String> =
        withContext(Dispatchers.IO) {
            if (paragraphs.isEmpty()) return@withContext emptyList()
            val results = MutableList(paragraphs.size) { "" }
            val missingIdx = mutableListOf<Int>()
            paragraphs.forEachIndexed { idx, text ->
                val cached = synchronized(translationCache) { translationCache[text] }
                if (cached != null) {
                    results[idx] = cached
                } else {
                    missingIdx.add(idx)
                }
            }
            if (missingIdx.isEmpty()) return@withContext results

            val numbered = missingIdx.mapIndexed { pos, origIdx ->
                "[${pos + 1}] ${paragraphs[origIdx].take(450)}"
            }.joinToString("\n")

            val prompt = buildString {
                append("你是专业网页双语翻译器。请将下面编号段落翻译成自然流畅的简体中文（若原文已是中文则译为地道英文）。")
                append("严格保持相同的 `[序号] 译文` 行格式，不要输出任何额外解释：\n\n")
                append(numbered)
            }

            val raw = streamChat(
                config = config,
                systemPrompt = "你是一个精准、简洁的网页双语翻译助手。",
                history = listOf(AiChatMessage("tr", "user", prompt)),
                onDelta = {}
            )

            val parsedMap = HashMap<Int, String>()
            val regex = Regex("^\\[(\\d+)]\\s*(.+)$")
            raw.lines().forEach { line ->
                val m = regex.find(line.trim())
                if (m != null) {
                    val num = m.groupValues[1].toIntOrNull()
                    if (num != null) parsedMap[num] = m.groupValues[2].trim()
                }
            }

            missingIdx.forEachIndexed { pos, origIdx ->
                val tr = parsedMap[pos + 1]
                if (!tr.isNullOrBlank()) {
                    results[origIdx] = tr
                    synchronized(translationCache) {
                        translationCache[paragraphs[origIdx]] = tr
                        if (translationCache.size > 400) {
                            val firstKey = translationCache.keys.firstOrNull()
                            if (firstKey != null) translationCache.remove(firstKey)
                        }
                    }
                }
            }
            results
        }

    companion object {
        const val EXTRACT_PAGE_TEXT_JS = """
            (function(){
              var title = document.title || '';
              var url = location.href || '';
              var text = (document.body && document.body.innerText) ? document.body.innerText : '';
              text = text.replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000);
              return JSON.stringify({ title: title, url: url, text: text });
            })();
        """

        const val COLLECT_TRANSLATABLE_JS = """
            (function(){
              var existing = document.querySelectorAll('.lucent-bilingual-tr');
              if (existing.length > 0) {
                existing.forEach(function(el){ el.remove(); });
                return JSON.stringify({ toggledOff: true, items: [] });
              }
              var nodes = Array.from(document.querySelectorAll('h1,h2,h3,p,li,blockquote'));
              var out = [];
              var seq = 0;
              for (var i = 0; i < nodes.length && out.length < 18; i++) {
                var n = nodes[i];
                if (n.closest('nav,header,footer,script,style,pre,code')) continue;
                var txt = (n.innerText || '').trim();
                if (txt.length < 18 || txt.length > 600) continue;
                var tid = 'ltr-' + (++seq);
                n.setAttribute('data-lucent-tr-id', tid);
                out.push({ id: tid, text: txt });
              }
              return JSON.stringify({ toggledOff: false, items: out });
            })();
        """

        fun buildInjectTranslationsJs(pairs: List<Pair<String, String>>): String {
            val arr = JsonArray()
            pairs.forEach { (id, text) ->
                if (text.isNotBlank()) {
                    arr.add(JsonObject().apply {
                        addProperty("id", id)
                        addProperty("text", text)
                    })
                }
            }
            return """
                (function(){
                  var items = ${arr};
                  items.forEach(function(it){
                    var el = document.querySelector('[data-lucent-tr-id="' + it.id + '"]');
                    if (!el) return;
                    var div = document.createElement('div');
                    div.className = 'lucent-bilingual-tr';
                    div.style.cssText = 'margin-top:4px;padding:6px 10px;border-left:3px solid #6366f1;background:rgba(99,102,241,0.08);border-radius:6px;font-size:0.92em;line-height:1.55;opacity:0.94;';
                    div.textContent = it.text;
                    el.insertAdjacentElement('afterend', div);
                  });
                })();
            """.trimIndent()
        }
    }
}
