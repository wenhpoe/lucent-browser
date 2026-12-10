import { app, type WebContents } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { PageVibeMod } from '@shared/types'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'
import { completeLlmJson, hasConfiguredLlm } from '@main/ai/llm-client'

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return ''
  }
}

const INSPECT_DOM_SKELETON_SCRIPT = `(() => {
  const summarize = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string'
      ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3).map((c) => '.' + c).join('')
      : '';
    const r = el.getBoundingClientRect();
    return tag + id + cls + ' (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')';
  };
  const landmarks = Array.from(document.querySelectorAll('header, nav, main, article, aside, footer, [role="main"], [role="complementary"], [class*="sidebar"], [class*="recommend"], [class*="ad"], [class*="modal"], [class*="banner"]'))
    .slice(0, 35)
    .map(summarize);
  const bg = window.getComputedStyle(document.body).backgroundColor;
  const fg = window.getComputedStyle(document.body).color;
  return {
    url: location.href,
    title: document.title,
    bodyBg: bg,
    bodyColor: fg,
    landmarks,
    sampleText: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1000)
  };
})()`

/**
 * Built-in deterministic quick-preset fallback when user has not configured an API Key yet
 */
function buildPresetFallback(prompt: string): { name: string; description: string; css: string; js: string } | null {
  const p = prompt.toLowerCase()
  if (/(暗黑|深色|护眼|夜间|dark)/i.test(p)) {
    return {
      name: '护眼深色模式',
      description: '智能反色护眼深色主题（保留图片与视频原色）',
      css: `html { filter: invert(0.90) hue-rotate(180deg) !important; background: #11141c !important; }
img, video, picture, canvas, svg, iframe { filter: invert(1) hue-rotate(180deg) !important; }`,
      js: ''
    }
  }
  if (/(加宽|宽屏|居中|专注|去侧边栏|隐藏侧边栏|隐藏推荐)/i.test(p)) {
    return {
      name: '专注宽屏阅读',
      description: '隐藏侧边栏与推荐干扰区，居中加宽主体内容',
      css: `aside, [role="complementary"], [class*="sidebar"], [class*="recommend"], [class*="related"], [class*="right-rail"], [class*="ad-"], [id*="ad-"] { display: none !important; }
main, article, [role="main"] { max-width: 960px !important; width: 100% !important; margin-left: auto !important; margin-right: auto !important; }`,
      js: ''
    }
  }
  if (/(字号|大字|放大字体|字体)/i.test(p)) {
    return {
      name: '舒适大字号排版',
      description: '放大正文阅读字号并放宽行距',
      css: `article, main, p, li { font-size: 17px !important; line-height: 1.85 !important; }`,
      js: ''
    }
  }
  return null
}

export class PageVibeModEngine {
  private filePath: string
  private mods: PageVibeMod[]

  constructor(private browser: BrowserManager) {
    this.filePath = join(app.getPath('userData'), 'lucent-page-mods.json')
    this.mods = this.load()
  }

  private load(): PageVibeMod[] {
    try {
      if (!existsSync(this.filePath)) return []
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return Array.isArray(parsed) ? (parsed as PageVibeMod[]) : []
    } catch {
      return []
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.mods, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  private emitUpdated(): void {
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.PAGE_MOD_UPDATED, this.list())
    }
  }

  list(domain?: string): PageVibeMod[] {
    if (!domain) return [...this.mods]
    const clean = domain.replace(/^www\./i, '').toLowerCase()
    return this.mods.filter((m) => m.domain === clean || clean.endsWith('.' + m.domain))
  }

  async injectModIntoWebContents(wc: WebContents, mod: PageVibeMod): Promise<void> {
    if (wc.isDestroyed()) return
    try {
      await wc.executeJavaScript(`(() => {
        const id = ${JSON.stringify(mod.id)};
        const css = ${JSON.stringify(mod.css || '')};
        const js = ${JSON.stringify(mod.js || '')};
        const styleId = 'lucent-mod-css-' + id;
        let st = document.getElementById(styleId);
        if (css) {
          if (!st) {
            st = document.createElement('style');
            st.id = styleId;
            st.setAttribute('data-lucent-mod', id);
            (document.head || document.documentElement).appendChild(st);
          }
          st.textContent = css;
        } else if (st) {
          st.remove();
        }
        if (js) {
          window.__lucentModApplied = window.__lucentModApplied || {};
          if (!window.__lucentModApplied[id]) {
            window.__lucentModApplied[id] = true;
            try {
              const fn = new Function(js);
              fn();
            } catch (e) {
              console.warn('[Lucent Vibe-Mod]', id, e);
            }
          }
        }
      })()`)
    } catch {
      // Ignore injection errors on protected pages
    }
  }

  async removeModFromWebContents(wc: WebContents, modId: string, hadJs: boolean): Promise<void> {
    if (wc.isDestroyed()) return
    try {
      await wc.executeJavaScript(`(() => {
        const st = document.getElementById('lucent-mod-css-' + ${JSON.stringify(modId)});
        if (st) st.remove();
      })()`)
      if (hadJs) {
        wc.reload()
      }
    } catch {
      // Ignore
    }
  }

  async applyMatchingModsToTab(wc: WebContents, url: string): Promise<void> {
    if (!url || !/^https?:\/\//i.test(url) || wc.isDestroyed()) return
    const domain = extractDomain(url)
    if (!domain) return
    const matching = this.list(domain).filter((m) => m.enabled)
    for (const mod of matching) {
      await this.injectModIntoWebContents(wc, mod)
    }
  }

  async generateMod(prompt: string, tabId?: string): Promise<PageVibeMod> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('请先打开一个网页再使用 AI 改网页。')
    const info = this.browser.getTabInfo(id)
    const wc = this.browser.getTabWebContents(id)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('内置页面暂不支持网页改造，请切换到目标网站。')
    }

    const domain = extractDomain(info.url)
    if (!domain) throw new Error('无法识别当前网站域名。')

    const settings = this.browser.settings.get()
    let generated: { name: string; description: string; css: string; js: string }

    if (!hasConfiguredLlm(settings)) {
      const preset = buildPresetFallback(prompt)
      if (!preset) {
        throw new Error('自定义网页改造需先配置 DeepSeek/OpenAI API Key（免 Key 暂支持：护眼暗黑 / 隐藏侧边栏 / 放大字号）。')
      }
      generated = preset
    } else {
      const skeleton = await wc.executeJavaScript(INSPECT_DOM_SKELETON_SCRIPT).catch(() => ({
        url: info.url,
        title: info.title,
        landmarks: []
      }))

      const raw = await completeLlmJson<{
        name?: string
        description?: string
        css?: string
        js?: string
      }>(
        settings,
        `你是 Lucent 浏览器的零代码网页改造专家（类似轻量油猴脚本生成器）。
根据用户的自然语言改造需求和当前页面 DOM 结构，生成安全、精准、立即可生效的 CSS（优先使用 CSS）和可选的纯 JS 增强脚本。
严格返回 JSON：
{
  "name": "简短改造名称（<=12字）",
  "description": "一句话说明改了什么（<=36字）",
  "css": "可直接放入 <style> 的 CSS，不需要时留空字符串",
  "js": "可选的纯前端 JS 增强（不得发起外部恶意请求或窃取 Cookie，不需要时留空字符串）"
}
规则：
1. 尽量优先用高优先级 CSS (!important) 实现视觉与去干扰改造，零破坏、随时可无刷新撤回。
2. 需要货币换算、自动展开全文、添加快捷按钮等动态能力时，再写健壮防报错的 js（使用 try/catch）。
3. 严禁隐藏或干扰 #__lucent_agent_hud__、#__lucent_ghost_writer__。`,
        `用户改造需求：${prompt}
目标域名：${domain}
页面结构摘要：
${JSON.stringify(skeleton).slice(0, 4000)}`,
        { preferFast: false, temperature: 0.2, timeoutMs: 45_000 }
      )

      generated = {
        name: raw.name?.trim() || prompt.slice(0, 14),
        description: raw.description?.trim() || prompt.slice(0, 40),
        css: (raw.css || '').trim(),
        js: (raw.js || '').trim()
      }
      if (!generated.css && !generated.js) {
        throw new Error('AI 未生成有效的页面样式或脚本，请换个更具体的描述重试。')
      }
    }

    const now = Date.now()
    const mod: PageVibeMod = {
      id: `mod-${now}-${Math.random().toString(36).slice(2, 6)}`,
      domain,
      name: generated.name,
      prompt: prompt.trim(),
      description: generated.description,
      css: generated.css,
      js: generated.js,
      enabled: true,
      createdAt: now,
      updatedAt: now
    }
    this.mods.unshift(mod)
    this.save()
    await this.injectModIntoWebContents(wc, mod)
    this.emitUpdated()
    this.browser.sendToast(`已为 ${domain} 启用「${mod.name}」`, 'success')
    return mod
  }

  async toggleMod(modId: string): Promise<PageVibeMod[]> {
    const mod = this.mods.find((m) => m.id === modId)
    if (!mod) return this.list()
    mod.enabled = !mod.enabled
    mod.updatedAt = Date.now()
    this.save()
    this.emitUpdated()

    // Apply or remove immediately on all open matching tabs
    for (const tab of this.browser.getStateSnapshot().tabs) {
      if (tab.isInternal || tab.isHibernated) continue
      if (extractDomain(tab.url) !== mod.domain) continue
      const wc = this.browser.getTabWebContents(tab.id)
      if (!wc || wc.isDestroyed()) continue
      if (mod.enabled) {
        await this.injectModIntoWebContents(wc, mod)
      } else {
        await this.removeModFromWebContents(wc, mod.id, Boolean(mod.js))
      }
    }
    return this.list()
  }

  async deleteMod(modId: string): Promise<PageVibeMod[]> {
    const mod = this.mods.find((m) => m.id === modId)
    this.mods = this.mods.filter((m) => m.id !== modId)
    this.save()
    this.emitUpdated()

    if (mod) {
      for (const tab of this.browser.getStateSnapshot().tabs) {
        if (tab.isInternal || tab.isHibernated) continue
        if (extractDomain(tab.url) !== mod.domain) continue
        const wc = this.browser.getTabWebContents(tab.id)
        if (!wc || wc.isDestroyed()) continue
        await this.removeModFromWebContents(wc, mod.id, Boolean(mod.js))
      }
    }
    return this.list()
  }
}
