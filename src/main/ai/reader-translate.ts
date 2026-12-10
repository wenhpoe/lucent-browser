import type { WebContents } from 'electron'
import type { LucentSettings } from '@shared/types'
import { extractPageContent } from '@main/ai/page-extractor'

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Toggles an ultra-clean, zero-distraction Liquid Reader overlay directly inside
 * the target webpage using our lazy Readability extractor.
 */
export async function toggleImmersiveReader(tabId: string, wc: WebContents): Promise<boolean> {
  const alreadyOpen = (await wc.executeJavaScript(
    `(() => { const el = document.getElementById('lucent-reader-root'); if (el) { el.remove(); document.documentElement.style.overflow = ''; return true; } return false; })()`
  )) as boolean
  if (alreadyOpen) return false

  const extracted = await extractPageContent(tabId, wc)
  const rawLines = (extracted.markdown || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  const readMinutes = Math.max(1, Math.round((extracted.markdown || '').length / 420))
  const host = (() => {
    try {
      return new URL(extracted.url).hostname.replace(/^www\./, '')
    } catch {
      return extracted.url
    }
  })()

  const bodyHtml = rawLines
    .map((block) => {
      const headingMatch = block.match(/^#{1,6}\s+(.+)$/)
      if (headingMatch) {
        return `<h2 class="lr-h2">${escapeHtml(headingMatch[1].trim())}</h2>`
      }
      const cleaned = block
        .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`>#]/g, '')
        .trim()
      if (!cleaned) return ''
      return `<p class="lr-p">${escapeHtml(cleaned)}</p>`
    })
    .filter(Boolean)
    .join('')

  const payload = JSON.stringify({
    title: extracted.title || '阅读模式',
    byline: host,
    readMinutes,
    bodyHtml: bodyHtml || `<p class="lr-p">暂无可提取的正文内容。</p>`
  })

  await wc.executeJavaScript(`(() => {
    const data = ${payload};
    const root = document.createElement('div');
    root.id = 'lucent-reader-root';
    root.innerHTML = \`
      <style>
        #lucent-reader-root {
          position: fixed; inset: 0; z-index: 2147483646;
          background: #f8f6f1; color: #1c1b18;
          overflow-y: auto; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif;
          transition: background 0.25s ease, color 0.25s ease;
          --lr-size: 18px; --lr-muted: #6c675d; --lr-bar: rgba(255,255,255,0.82); --lr-border: rgba(0,0,0,0.08);
        }
        #lucent-reader-root[data-theme="sepia"] {
          background: #f3ead8; color: #2b2116; --lr-muted: #78664e; --lr-bar: rgba(249,241,226,0.88);
        }
        #lucent-reader-root[data-theme="dark"] {
          background: #12151c; color: #e2e8f0; --lr-muted: #94a3b8; --lr-bar: rgba(22,27,36,0.86); --lr-border: rgba(255,255,255,0.1);
        }
        .lr-toolbar {
          position: sticky; top: 14px; max-width: 720px; margin: 14px auto 0;
          padding: 8px 14px; border-radius: 999px;
          background: var(--lr-bar); backdrop-filter: blur(18px);
          border: 1px solid var(--lr-border);
          box-shadow: 0 10px 30px rgba(0,0,0,0.08);
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
          font-size: 12px;
        }
        .lr-group { display: flex; align-items: center; gap: 6px; }
        .lr-btn {
          border: 1px solid var(--lr-border); background: transparent; color: inherit;
          padding: 4px 10px; border-radius: 999px; cursor: pointer; font-size: 12px; font-weight: 500;
        }
        .lr-btn:hover { background: rgba(128,128,128,0.14); }
        .lr-article {
          max-width: 720px; margin: 38px auto 110px; padding: 0 24px;
        }
        .lr-meta { color: var(--lr-muted); font-size: 13px; margin-bottom: 12px; }
        .lr-title { font-size: 32px; line-height: 1.3; font-weight: 700; margin: 0 0 28px; letter-spacing: -0.02em; }
        .lr-h2 { font-size: calc(var(--lr-size) * 1.24); line-height: 1.4; margin: 30px 0 12px; font-weight: 650; }
        .lr-p { font-size: var(--lr-size); line-height: 1.88; margin: 0 0 18px; }
      </style>
      <div class="lr-toolbar">
        <div class="lr-group">
          <span style="font-weight:600;">Lucent 护眼阅读</span>
          <span style="color:var(--lr-muted);">· 约 \${data.readMinutes} 分钟</span>
        </div>
        <div class="lr-group">
          <button class="lr-btn" data-act="smaller">A-</button>
          <button class="lr-btn" data-act="larger">A+</button>
          <button class="lr-btn" data-act="theme-light">纸白</button>
          <button class="lr-btn" data-act="theme-sepia">羊皮纸</button>
          <button class="lr-btn" data-act="theme-dark">深邃夜读</button>
          <button class="lr-btn" data-act="close" style="font-weight:600;">退出</button>
        </div>
      </div>
      <article class="lr-article">
        <div class="lr-meta">\${data.byline}</div>
        <h1 class="lr-title">\${data.title}</h1>
        \${data.bodyHtml}
      </article>
    \`;
    let size = 18;
    root.addEventListener('click', (e) => {
      const act = e.target?.getAttribute?.('data-act');
      if (!act) return;
      if (act === 'smaller') { size = Math.max(14, size - 2); root.style.setProperty('--lr-size', size + 'px'); }
      else if (act === 'larger') { size = Math.min(28, size + 2); root.style.setProperty('--lr-size', size + 'px'); }
      else if (act === 'theme-light') root.removeAttribute('data-theme');
      else if (act === 'theme-sepia') root.setAttribute('data-theme', 'sepia');
      else if (act === 'theme-dark') root.setAttribute('data-theme', 'dark');
      else if (act === 'close') { root.remove(); document.documentElement.style.overflow = ''; }
    });
    document.documentElement.style.overflow = 'hidden';
    document.body.appendChild(root);
  })()`)
  return true
}

function resolveTranslateProvider(settings: LucentSettings): {
  baseUrl: string
  apiKey: string
  model: string
} {
  if (settings.deepseek.apiKey.trim()) {
    return {
      baseUrl: (settings.deepseek.baseUrl.trim() || 'https://api.deepseek.com').replace(/\/+$/, ''),
      apiKey: settings.deepseek.apiKey.trim(),
      model: settings.deepseek.chatModel.trim() || 'deepseek-chat'
    }
  }
  if (settings.openai.apiKey.trim()) {
    return {
      baseUrl: (settings.openai.baseUrl.trim() || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      apiKey: settings.openai.apiKey.trim(),
      model: settings.openai.fastModel.trim() || settings.openai.chatModel.trim() || 'gpt-4o-mini'
    }
  }
  throw new Error('双语对照翻译需先在设置页配置 DeepSeek 或 OpenAI API Key。')
}

/**
 * Toggles inline paragraph-level bilingual translation right underneath each
 * visible paragraph using DeepSeek / OpenAI in fast parallel chunks.
 */
export async function toggleBilingualTranslate(
  wc: WebContents,
  settings: LucentSettings
): Promise<{ active: boolean; translatedCount?: number; message?: string }> {
  const removed = (await wc.executeJavaScript(`(() => {
    const existing = document.querySelectorAll('.lucent-bilingual-tr');
    if (existing.length > 0) {
      existing.forEach((n) => n.remove());
      document.querySelectorAll('[data-lucent-tr-id]').forEach((el) => el.removeAttribute('data-lucent-tr-id'));
      return true;
    }
    return false;
  })()`)) as boolean
  if (removed) {
    return { active: false, message: '已关闭双语对照翻译' }
  }

  let provider: { baseUrl: string; apiKey: string; model: string }
  try {
    provider = resolveTranslateProvider(settings)
  } catch (err) {
    return { active: false, message: err instanceof Error ? err.message : String(err) }
  }

  // Inject clean inline styles & harvest visible readable paragraphs
  const blocks = (await wc.executeJavaScript(`(() => {
    if (!document.getElementById('lucent-bilingual-style')) {
      const st = document.createElement('style');
      st.id = 'lucent-bilingual-style';
      st.textContent = '.lucent-bilingual-tr{margin:6px 0 12px;padding:6px 10px;border-left:2.5px solid #38bdf8;background:rgba(56,189,248,0.08);border-radius:0 8px 8px 0;font-size:0.94em;line-height:1.68;color:inherit;opacity:0.92;}';
      document.head.appendChild(st);
    }
    const nodes = Array.from(document.querySelectorAll('h1, h2, h3, p, li, blockquote'));
    const out = [];
    let seq = 1;
    for (const el of nodes) {
      if (out.length >= 36) break;
      if (el.closest('nav, header, footer, script, style, pre, code, .lucent-bilingual-tr')) continue;
      if (el.querySelector('p, h1, h2, h3')) continue;
      const text = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (text.length < 14 || text.length > 900) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 12) continue;
      const id = String(seq++);
      el.setAttribute('data-lucent-tr-id', id);
      out.push({ id, text });
    }
    return out;
  })()`)) as Array<{ id: string; text: string }>

  if (blocks.length === 0) {
    return { active: false, message: '当前页面未检测到可翻译的正文段落' }
  }

  // Auto-detect target language: if majority CJK -> translate to natural English, else Simplified Chinese
  const sample = blocks.slice(0, 8).map((b) => b.text).join(' ')
  const cjkCount = (sample.match(/[\u4e00-\u9fff]/g) ?? []).length
  const targetLang = cjkCount > sample.length * 0.25 ? '地道自然的英文' : '流畅准确的简体中文'

  const chunkSize = 8
  let translatedCount = 0

  for (let i = 0; i < blocks.length; i += chunkSize) {
    if (wc.isDestroyed()) break
    const chunk = blocks.slice(i, i + chunkSize)
    try {
      const res = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey}`
        },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content: `你是专业网页双语翻译器。将输入 JSON 数组中的每段 text 翻译成${targetLang}，保留专业术语。严格输出 JSON 对象 {"translations":[{"id":"...","tr":"..."}]}，不要任何多余说明。`
            },
            { role: 'user', content: JSON.stringify(chunk) }
          ]
        })
      })
      if (!res.ok) continue
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>
      }
      const raw = (json.choices?.[0]?.message?.content ?? '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
      const parsed = JSON.parse(raw) as { translations?: Array<{ id: string; tr: string }> }
      const list = parsed.translations ?? []
      if (list.length > 0 && !wc.isDestroyed()) {
        translatedCount += list.length
        await wc.executeJavaScript(`(() => {
          const items = ${JSON.stringify(list)};
          for (const it of items) {
            const host = document.querySelector('[data-lucent-tr-id="' + it.id + '"]');
            if (!host || !it.tr) continue;
            if (host.nextElementSibling?.classList?.contains('lucent-bilingual-tr')) continue;
            const div = document.createElement('div');
            div.className = 'lucent-bilingual-tr';
            div.textContent = it.tr;
            host.insertAdjacentElement('afterend', div);
          }
        })()`)
      }
    } catch {
      // Skip failing chunk gracefully
    }
  }

  return {
    active: translatedCount > 0,
    translatedCount,
    message: translatedCount > 0 ? `已对照翻译 ${translatedCount} 个段落` : '翻译请求未返回内容'
  }
}
