import type { WebContents } from 'electron'
import type { LucentSettings } from '@shared/types'
import { extractPageContent } from '@main/ai/page-extractor'
import {
  completeLlmJson,
  hasConfiguredLlm,
  lucentFetch
} from '@main/ai/llm-client'
import { translationCache, type TranslationEngineTag } from '@main/ai/translation-cache'

export interface BilingualTranslateOptions {
  forceRefresh?: boolean
  onStartTranslating?: () => void
}

export interface BilingualTranslateResult {
  active: boolean
  translatedCount?: number
  cachedCount?: number
  message?: string
}

const inFlightWebContents = new Set<number>()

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

interface CollectedBlock {
  id: string
  text: string
  inlineMount: boolean
}

interface TranslatedPair {
  id: string
  tr: string
}

async function translateBatchViaLlm(
  chunk: CollectedBlock[],
  targetCode: 'zh-CN' | 'en',
  settings: LucentSettings
): Promise<TranslatedPair[]> {
  const targetDesc = targetCode === 'en' ? 'natural, idiomatic English' : '流畅、地道、准确的简体中文'
  const raw = await completeLlmJson<
    { translations?: Array<{ id?: string | number; tr?: string; text?: string }> } | Array<{ id?: string | number; tr?: string; text?: string }>
  >(
    settings,
    `你是专业网页双语对照翻译器。将输入的每一项 text 翻译为${targetDesc}，保留代码与专有名词。
严格返回 JSON 对象：{"translations":[{"id":"...","tr":"译文"}]}，不要输出多余说明。`,
    JSON.stringify(chunk.map((c) => ({ id: c.id, text: c.text }))),
    { preferFast: true, temperature: 0.15, timeoutMs: 22_000 }
  )

  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.translations) ? raw.translations : []
  const out: TranslatedPair[] = []
  for (const item of arr) {
    const id = String(item?.id ?? '').trim()
    const tr = String(item?.tr ?? item?.text ?? '').trim()
    if (id && tr) out.push({ id, tr })
  }
  return out
}

/**
 * Zero-config free translation fallback using Google Translate GTX (via Electron net.fetch,
 * respecting system proxy) with MyMemory fallback for direct mainland networks.
 */
async function translateSingleFree(text: string, targetCode: 'zh-CN' | 'en'): Promise<string> {
  // 1. Google GTX endpoint (fast, high quality, supports auto-detect)
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetCode
    )}&dt=t&q=${encodeURIComponent(text)}`
    const res = await lucentFetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0'
      },
      timeoutMs: 9000
    })
    if (res.ok) {
      const data = (await res.json()) as unknown[]
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const joined = (data[0] as unknown[])
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim()
        if (joined) return joined
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  // 2. MyMemory public fallback (works even without Google access)
  try {
    const langPair = targetCode === 'en' ? 'zh-CN|en' : 'en|zh-CN'
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 480)
    )}&langpair=${encodeURIComponent(langPair)}`
    const res = await lucentFetch(url, { method: 'GET', timeoutMs: 9000 })
    if (res.ok) {
      const data = (await res.json()) as {
        responseData?: { translatedText?: string }
      }
      const tr = data.responseData?.translatedText?.trim()
      if (tr && !/^MYMEMORY WARNING/i.test(tr)) {
        return tr
      }
    }
  } catch {
    // Ignore
  }
  return ''
}

async function translateBatchFree(
  chunk: CollectedBlock[],
  targetCode: 'zh-CN' | 'en'
): Promise<TranslatedPair[]> {
  // Pack multiple short paragraphs with a rare sentinel to translate in 1 fast round-trip
  const SEP = '\n[[[LUCENT_TR_SEP]]]\n'
  const combined = chunk.map((c) => c.text).join(SEP)
  if (combined.length <= 2800) {
    const joined = await translateSingleFree(combined, targetCode)
    if (joined) {
      const parts = joined.split(/\s*\[\[\[LUCENT_TR_SEP\]\]\]\s*/i)
      if (parts.length === chunk.length) {
        return chunk
          .map((c, idx) => ({ id: c.id, tr: (parts[idx] ?? '').trim() }))
          .filter((p) => Boolean(p.tr) && p.tr.toLowerCase() !== chunk.find((c) => c.id === p.id)?.text.toLowerCase())
      }
    }
  }

  // Fallback to individual parallel calls if delimiter shifted
  const settled = await Promise.all(
    chunk.map(async (item) => {
      const tr = await translateSingleFree(item.text, targetCode)
      return { id: item.id, tr }
    })
  )
  return settled.filter((p) => Boolean(p.tr))
}

async function updatePageBadge(wc: WebContents, text: string | null): Promise<void> {
  if (wc.isDestroyed()) return
  try {
    await wc.executeJavaScript(`(() => {
      let badge = document.getElementById('lucent-bilingual-badge');
      const txt = ${JSON.stringify(text)};
      if (!txt) {
        if (badge) badge.remove();
        return;
      }
      if (!badge) {
        badge = document.createElement('div');
        badge.id = 'lucent-bilingual-badge';
        badge.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483645;padding:7px 13px;border-radius:999px;background:rgba(15,23,42,0.88);color:#e2e8f0;font:500 12px/1.3 -apple-system,Segoe UI,PingFang SC,sans-serif;border:1px solid rgba(96,165,250,0.42);box-shadow:0 10px 28px rgba(0,0,0,0.34);backdrop-filter:blur(12px);pointer-events:none;transition:opacity 0.2s ease;';
        (document.body || document.documentElement).appendChild(badge);
      }
      badge.textContent = txt;
    })()`)
  } catch {
    // Ignore
  }
}

/**
 * Dual-engine inline paragraph-level bilingual translation with two-tier caching:
 * - Tier 1 (In-Page DOM Toggle): closing hides translated nodes via CSS instead of deleting DOM,
 *   so re-opening restores existing paragraphs in 0ms while incrementally translating any newly scrolled content.
 * - Tier 2 (Persistent Paragraph LRU Cache): caches source-text hashes -> translations on disk (8000 entries / 30d TTL),
 *   so page reloads, reopened tabs, and repeated UI paragraphs resolve instantaneously without duplicate API/token usage.
 * - Uses configured DeepSeek / OpenAI LLM when API Key is set, seamlessly falling back to zero-config Google GTX / MyMemory.
 */
export async function toggleBilingualTranslate(
  wc: WebContents,
  settings: LucentSettings,
  opts?: BilingualTranslateOptions
): Promise<BilingualTranslateResult> {
  const wcId = wc.id
  if (inFlightWebContents.has(wcId)) {
    return { active: true, message: '当前页面正在翻译中，请稍候...' }
  }
  inFlightWebContents.add(wcId)

  try {
    const forceRefresh = Boolean(opts?.forceRefresh)

    // Step 1: Inspect & manage Tier-1 in-page DOM state (hide / restore / reset)
    const domState = (await wc.executeJavaScript(`(() => {
      const STYLE_CSS = [
        '.lucent-bilingual-tr{display:block !important;margin:5px 0 8px !important;padding:5px 10px !important;border-left:2.5px solid #38bdf8 !important;background:rgba(56,189,248,0.09) !important;border-radius:0 8px 8px 0 !important;font-size:0.92em !important;font-weight:400 !important;line-height:1.62 !important;color:inherit !important;opacity:0.92 !important;white-space:normal !important;word-break:break-word !important;}',
        'span.lucent-bilingual-tr{margin:4px 0 2px !important;padding:3px 8px !important;}',
        'html.lucent-tr-hidden .lucent-bilingual-tr{display:none !important;}'
      ].join('');
      let st = document.getElementById('lucent-bilingual-style');
      if (!st) {
        st = document.createElement('style');
        st.id = 'lucent-bilingual-style';
        (document.head || document.documentElement).appendChild(st);
      }
      st.textContent = STYLE_CSS;

      const badge = document.getElementById('lucent-bilingual-badge');
      if (badge) badge.remove();

      const force = ${JSON.stringify(forceRefresh)};
      if (force) {
        document.documentElement.classList.remove('lucent-tr-hidden');
        delete document.documentElement.dataset.lucentTrTarget;
        document.querySelectorAll('.lucent-bilingual-tr').forEach((n) => n.remove());
        document.querySelectorAll('[data-lucent-tr-id]').forEach((el) => el.removeAttribute('data-lucent-tr-id'));
        return { action: 'scan', restoredCount: 0, idOffset: 0, savedTarget: '' };
      }

      // Clean up orphaned data-lucent-tr-id markers whose translated node disappeared (e.g. SPA re-render or prior network error)
      document.querySelectorAll('[data-lucent-tr-id]').forEach((el) => {
        const hasChild = Boolean(el.querySelector(':scope > .lucent-bilingual-tr'));
        const hasSibling = Boolean(el.nextElementSibling?.classList?.contains('lucent-bilingual-tr'));
        if (!hasChild && !hasSibling) {
          el.removeAttribute('data-lucent-tr-id');
        }
      });

      const existingNodes = document.querySelectorAll('.lucent-bilingual-tr');
      const existingCount = existingNodes.length;
      const isHidden = document.documentElement.classList.contains('lucent-tr-hidden');

      if (existingCount > 0 && !isHidden) {
        document.documentElement.classList.add('lucent-tr-hidden');
        return { action: 'hidden', restoredCount: existingCount, idOffset: 0, savedTarget: '' };
      }

      document.documentElement.classList.remove('lucent-tr-hidden');
      let maxId = 0;
      document.querySelectorAll('[data-lucent-tr-id]').forEach((el) => {
        const num = Number(el.getAttribute('data-lucent-tr-id'));
        if (Number.isFinite(num) && num > maxId) maxId = num;
      });
      const savedTarget = existingCount > 0 ? (document.documentElement.dataset.lucentTrTarget || '') : '';
      return {
        action: existingCount > 0 ? 'restored' : 'scan',
        restoredCount: existingCount,
        idOffset: maxId,
        savedTarget
      };
    })()`)) as {
      action: 'hidden' | 'restored' | 'scan'
      restoredCount: number
      idOffset: number
      savedTarget: string
    }

    if (domState.action === 'hidden') {
      return {
        active: false,
        translatedCount: domState.restoredCount,
        cachedCount: domState.restoredCount,
        message: '已隐藏双语对照（译文已缓存，再次点击秒开）'
      }
    }

    // Step 2: Harvest visible readable untranslated text blocks (supports incremental scroll discovery)
    const blocks = (await wc.executeJavaScript(`(() => {
      const idOffset = ${JSON.stringify(domState.idOffset)};
      const SKIP_ANCESTOR = 'script,style,noscript,svg,canvas,pre,code,kbd,samp,textarea,input,select,option,button,[contenteditable="true"],#__lucent_agent_hud__,#__lucent_ghost_writer__,.lucent-bilingual-tr';
      const BLOCK_TAGS = new Set(['H1','H2','H3','H4','H5','H6','P','LI','BLOCKQUOTE','FIGCAPTION','DT','DD','TD','TH','SUMMARY','ARTICLE','SECTION']);
      const candidates = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,dt,dd,td,th,summary,[role="heading"],[role="listitem"],div,a,span'));

      const seenTexts = new Set();
      const collected = [];
      const vh = window.innerHeight || 800;

      for (const el of candidates) {
        if (collected.length >= 110) break;
        if (el.closest(SKIP_ANCESTOR)) continue;
        if (el.hasAttribute('data-lucent-tr-id')) continue;
        if (el.querySelector(':scope > .lucent-bilingual-tr') || el.nextElementSibling?.classList?.contains('lucent-bilingual-tr')) continue;

        const tag = el.tagName;
        // For generic div/a/span, only keep leaf-like containers with direct text and no nested block elements
        if (!BLOCK_TAGS.has(tag)) {
          if (el.querySelector('h1,h2,h3,h4,h5,h6,p,li,blockquote,div,section,article,table,ul,ol')) continue;
          let hasDirectText = false;
          for (const child of el.childNodes) {
            if (child.nodeType === 3 && (child.textContent || '').trim().length >= 3) {
              hasDirectText = true;
              break;
            }
          }
          if (!hasDirectText) continue;
        } else {
          if (el.querySelector('p,h1,h2,h3,h4,blockquote,article,table')) continue;
        }

        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 48 || r.height < 11) continue;

        const text = (el.innerText || '').replace(/\\s+/g, ' ').trim();
        if (!text || text.length > 900) continue;
        // Skip tiny UI tokens, pure numbers, URLs, symbols
        const cjkLen = (text.match(/[\\u4e00-\\u9fff\\u3040-\\u30ff\\uac00-\\ud7af]/g) || []).length;
        const latinLen = (text.match(/[A-Za-z]/g) || []).length;
        if (cjkLen < 2 && latinLen < 4) continue;
        if (/^https?:\\/\\/\\S+$/i.test(text)) continue;

        // Skip if an already-collected parent contains this exact text
        const parentMatched = el.parentElement && el.parentElement.closest('[data-lucent-tr-id]');
        if (parentMatched) continue;

        const normKey = text.slice(0, 120);
        if (seenTexts.has(normKey) && text.length < 28) continue;
        seenTexts.add(normKey);

        const parentStyle = el.parentElement ? window.getComputedStyle(el.parentElement) : null;
        const parentIsFlexOrGrid = parentStyle ? /(flex|grid)/i.test(parentStyle.display) : false;
        const inlineMount = parentIsFlexOrGrid || tag === 'LI' || tag === 'TD' || tag === 'TH' || tag === 'A' || tag === 'SPAN' || tag === 'DIV';

        const inView = r.bottom >= -120 && r.top <= vh + 240;
        const dist = inView ? Math.abs(r.top) : Math.abs(r.top) + 10000;

        collected.push({ el, text, inlineMount, dist });
      }

      // Prioritize visible viewport content first so translations appear immediately
      collected.sort((a, b) => a.dist - b.dist);
      const chosen = collected.slice(0, 64);
      const out = [];
      for (let i = 0; i < chosen.length; i++) {
        const id = String(idOffset + i + 1);
        chosen[i].el.setAttribute('data-lucent-tr-id', id);
        out.push({ id, text: chosen[i].text, inlineMount: chosen[i].inlineMount });
      }
      return out;
    })()`)) as CollectedBlock[]

    if (blocks.length === 0) {
      if (domState.restoredCount > 0) {
        return {
          active: true,
          translatedCount: domState.restoredCount,
          cachedCount: domState.restoredCount,
          message: `已秒速恢复双语对照（${domState.restoredCount} 段 · 缓存命中）`
        }
      }
      return { active: false, message: '当前页面未检测到可翻译的文本内容' }
    }

    // Step 3: Resolve target language (preserve direction on incremental restore)
    let targetCode: 'zh-CN' | 'en'
    if (domState.savedTarget === 'en' || domState.savedTarget === 'zh-CN') {
      targetCode = domState.savedTarget
    } else {
      const sample = blocks.slice(0, 10).map((b) => b.text).join(' ')
      const cjkCount = (sample.match(/[\u4e00-\u9fff]/g) ?? []).length
      targetCode = cjkCount > sample.length * 0.25 ? 'en' : 'zh-CN'
    }

    if (!wc.isDestroyed()) {
      await wc.executeJavaScript(
        `document.documentElement.dataset.lucentTrTarget = ${JSON.stringify(targetCode)}`
      )
    }

    const blockById = new Map(blocks.map((b) => [b.id, b]))
    const inlineMap = Object.fromEntries(blocks.map((b) => [b.id, b.inlineMount]))

    const injectTranslations = async (list: TranslatedPair[]): Promise<void> => {
      if (list.length === 0 || wc.isDestroyed()) return
      await wc.executeJavaScript(`(() => {
        const items = ${JSON.stringify(list)};
        const inlineMap = ${JSON.stringify(inlineMap)};
        for (const it of items) {
          const host = document.querySelector('[data-lucent-tr-id="' + it.id + '"]');
          if (!host || !it.tr) continue;
          if (host.querySelector(':scope > .lucent-bilingual-tr') || host.nextElementSibling?.classList?.contains('lucent-bilingual-tr')) continue;
          const inlineMount = Boolean(inlineMap[it.id]);
          const node = document.createElement(inlineMount ? 'span' : 'div');
          node.className = 'lucent-bilingual-tr';
          node.textContent = it.tr;
          if (inlineMount) {
            host.appendChild(node);
          } else {
            host.insertAdjacentElement('afterend', node);
          }
        }
      })()`)
    }

    // Step 4: Tier-2 Persistent LRU Cache lookup (skip read only when forceRefresh is true)
    const cachedPairs: TranslatedPair[] = []
    const uncachedBlocks: CollectedBlock[] = []
    if (forceRefresh) {
      uncachedBlocks.push(...blocks)
    } else {
      for (const b of blocks) {
        const hit = translationCache.get(b.text, targetCode)
        if (hit) {
          cachedPairs.push({ id: b.id, tr: hit.tr })
        } else {
          uncachedBlocks.push(b)
        }
      }
    }

    if (cachedPairs.length > 0) {
      await injectTranslations(cachedPairs)
    }

    const totalCached = domState.restoredCount + cachedPairs.length

    // All blocks served from Tier-1 / Tier-2 cache — zero network calls!
    if (uncachedBlocks.length === 0) {
      return {
        active: true,
        translatedCount: totalCached,
        cachedCount: totalCached,
        message:
          domState.restoredCount > 0
            ? `已恢复并补齐双语对照（${totalCached} 段 · 全部命中缓存）`
            : `已完成双语对照（${totalCached} 段 · 全部命中本地缓存）`
      }
    }

    // Step 5: Translate only uncached blocks over network, persisting results into Tier-2 cache
    opts?.onStartTranslating?.()

    const useLlm = hasConfiguredLlm(settings)
    let usedEngine: TranslationEngineTag = useLlm ? 'llm' : 'free'

    const chunkSize = 8
    const chunks: CollectedBlock[][] = []
    for (let i = 0; i < uncachedBlocks.length; i += chunkSize) {
      chunks.push(uncachedBlocks.slice(i, i + chunkSize))
    }

    let freshTranslated = 0
    let completedBlocks = 0
    const badgePrefix =
      totalCached > 0 ? `Lucent 缓存命中 ${totalCached} 段 · 翻译新增` : 'Lucent 双语翻译中'
    await updatePageBadge(wc, `${badgePrefix} 0/${uncachedBlocks.length}...`)

    // Process up to 3 chunks concurrently for snappy UX
    const CONCURRENCY = 3
    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      if (wc.isDestroyed()) break
      const wave = chunks.slice(i, i + CONCURRENCY)
      await Promise.all(
        wave.map(async (chunk) => {
          if (wc.isDestroyed()) return
          let pairs: TranslatedPair[] = []
          let batchEngine: TranslationEngineTag = usedEngine
          if (usedEngine === 'llm') {
            try {
              pairs = await translateBatchViaLlm(chunk, targetCode, settings)
              batchEngine = 'llm'
            } catch {
              // Seamlessly fall back to built-in free engine if LLM fails
              usedEngine = 'free'
              batchEngine = 'free'
            }
          }
          if (pairs.length === 0) {
            batchEngine = 'free'
            pairs = await translateBatchFree(chunk, targetCode)
          }
          completedBlocks += chunk.length
          if (pairs.length > 0) {
            freshTranslated += pairs.length
            for (const pair of pairs) {
              const srcBlock = blockById.get(pair.id)
              if (srcBlock) {
                translationCache.set(srcBlock.text, targetCode, pair.tr, batchEngine)
              }
            }
            await injectTranslations(pairs)
          }
          await updatePageBadge(
            wc,
            `${badgePrefix} ${Math.min(completedBlocks, uncachedBlocks.length)}/${uncachedBlocks.length}...`
          )
        })
      )
    }

    await updatePageBadge(wc, null)

    const totalTranslated = totalCached + freshTranslated
    const engineLabel = usedEngine === 'llm' ? 'AI 模型' : '内置引擎'

    if (totalTranslated === 0) {
      return {
        active: false,
        translatedCount: 0,
        cachedCount: 0,
        message: '翻译网络请求超时，请检查网络连接或配置 AI 模型 Key 后重试'
      }
    }

    const detailMsg = forceRefresh
      ? `已重新翻译双语对照（${freshTranslated} 段 · ${engineLabel} · 已更新缓存）`
      : totalCached > 0
        ? `已完成双语对照（共 ${totalTranslated} 段 · 缓存命中 ${totalCached} / 新增 ${freshTranslated} · ${engineLabel}）`
        : `已完成双语对照翻译（${freshTranslated} 段 · ${engineLabel} · 已缓存）`

    return {
      active: true,
      translatedCount: totalTranslated,
      cachedCount: totalCached,
      message: detailMsg
    }
  } finally {
    inFlightWebContents.delete(wcId)
  }
}
