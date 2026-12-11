/* ==================== Interactive Live Lucent Browser Sandbox ==================== */
(() => {
  // Built-in rich interactive pages (zero X-Frame-Options issues, 100% authentic Lucent feel)
  const DEMO_PAGES = {
    'lucent://newtab': {
      title: '新标签页',
      url: 'lucent://newtab',
      container: 'work',
      kind: 'newtab'
    },
    'docs.lucent.ai': {
      title: 'Lucent Architecture Docs',
      url: 'https://docs.lucent.ai/architecture/local-first',
      container: 'work',
      kind: 'article',
      hasCookieBanner: true,
      heading: 'Local-First AI Browsing Without Cloud Lock-In',
      headingZh: '无云端绑定的本地优先 AI 浏览体验',
      paragraphs: [
        [
          'Lucent Browser runs directly on your machine with zero telemetry, combining DeepSeek, OpenAI, and local Ollama embeddings into a calm Optical Glass workspace.',
          'Lucent Browser 在你的本地设备直接运行且零遥测，将 DeepSeek、OpenAI 与本地 Ollama 语义向量融入安静克制的光学玻璃工作区。'
        ],
        [
          'Two-tier bilingual translation hides translated nodes in 0ms and stores up to 8,000 paragraphs in a persistent local LRU cache—reloading never wastes tokens.',
          '两级双语对照翻译支持 0ms 瞬时隐藏与恢复，并将最多 8,000 段译文持久化至本地 LRU 缓存——刷新或重开页面无需重复消耗 Token。'
        ],
        [
          'Every Space supports independent proxy routing and isolated multi-account containers, so work and personal sessions stay cleanly separated.',
          '每个工作空间均支持独立代理路由与同站多账号隔离容器，让工作与个人登录态彻底互不串号。'
        ]
      ]
    },
    'github.com/wenhpoe/lucent-browser': {
      title: 'wenhpoe/lucent-browser',
      url: 'https://github.com/wenhpoe/lucent-browser',
      container: 'personal',
      kind: 'github'
    },
    'api.lucent.ai/xray': {
      title: 'X-Ray API Lab',
      url: 'https://api.lucent.ai/xray',
      container: 'work',
      kind: 'xray'
    },
    'lucent://settings': {
      title: 'Lucent 设置',
      url: 'lucent://settings',
      container: '',
      kind: 'settings'
    }
  }

  // Procedural Web Audio ambient generator (rain / fireplace / cafe — zero audio assets!)
  class SandboxAmbientAudio {
    constructor() {
      this.ctx = null
      this.node = null
      this.gain = null
      this.active = null
    }
    stop() {
      try {
        if (this.node) this.node.stop()
      } catch {
        // Ignore
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {})
      }
      this.ctx = null
      this.node = null
      this.gain = null
      this.active = null
    }
    toggle(mode) {
      if (this.active === mode) {
        this.stop()
        return null
      }
      this.stop()
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return null
      const ctx = new AudioCtx()
      const bufferSize = ctx.sampleRate * 2
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
      const out = buffer.getChannelData(0)
      let last = 0
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1
        if (mode === 'rain') {
          out[i] = (last + 0.04 * white) / 1.04
          last = out[i]
          out[i] *= 2.4
        } else if (mode === 'fireplace') {
          last = (last + 0.02 * white) / 1.02
          const crackle = Math.random() > 0.9985 ? (Math.random() - 0.5) * 0.8 : 0
          out[i] = last * 3.2 + crackle
        } else {
          // cafe warm murmur
          last = (last + 0.06 * white) / 1.06
          out[i] = last * 1.9
        }
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = mode === 'rain' ? 1400 : mode === 'fireplace' ? 680 : 950
      const gain = ctx.createGain()
      gain.gain.value = 0.14
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start()
      this.ctx = ctx
      this.node = src
      this.gain = gain
      this.active = mode
      return mode
    }
  }

  function safeMath(expr) {
    const clean = expr.replace(/\s+/g, '')
    if (!clean || !/^[0-9+\-*/().%^]+$/.test(clean) || !/[+\-*/%^]/.test(clean)) return null
    let i = 0
    const parseExpr = () => {
      let l = parseTerm()
      while (i < clean.length && (clean[i] === '+' || clean[i] === '-')) {
        const op = clean[i++]
        const r = parseTerm()
        l = op === '+' ? l + r : l - r
      }
      return l
    }
    const parseTerm = () => {
      let l = parsePow()
      while (i < clean.length && (clean[i] === '*' || clean[i] === '/' || clean[i] === '%')) {
        const op = clean[i++]
        const r = parsePow()
        l = op === '*' ? l * r : op === '/' ? (r === 0 ? NaN : l / r) : l % r
      }
      return l
    }
    const parsePow = () => {
      let b = parseUnary()
      if (i < clean.length && clean[i] === '^') {
        i++
        b = Math.pow(b, parsePow())
      }
      return b
    }
    const parseUnary = () => {
      if (clean[i] === '+') {
        i++
        return parseUnary()
      }
      if (clean[i] === '-') {
        i++
        return -parseUnary()
      }
      if (clean[i] === '(') {
        i++
        const v = parseExpr()
        if (clean[i] !== ')') return NaN
        i++
        return v
      }
      const s = i
      while (i < clean.length && /[0-9.]/.test(clean[i])) i++
      return s === i ? NaN : Number(clean.slice(s, i))
    }
    const v = parseExpr()
    if (i !== clean.length || !Number.isFinite(v)) return null
    return Number(v.toFixed(6)).toString()
  }

  function createSandbox() {
    const modal = document.getElementById('lucent-sandbox-modal')
    if (!modal) return null

    const ambient = new SandboxAmbientAudio()
    let tabSeq = 5
    const sb = {
      open: false,
      tabs: [
        {
          id: 't1',
          pageKey: 'lucent://newtab',
          history: ['lucent://newtab'],
          histIdx: 0,
          trState: 'off', // off | on | hidden
          hibernated: false
        },
        {
          id: 't2',
          pageKey: 'docs.lucent.ai',
          history: ['docs.lucent.ai'],
          histIdx: 0,
          trState: 'off',
          hibernated: false
        },
        {
          id: 't3',
          pageKey: 'github.com/wenhpoe/lucent-browser',
          history: ['github.com/wenhpoe/lucent-browser'],
          histIdx: 0,
          trState: 'off',
          hibernated: false
        },
        {
          id: 't4',
          pageKey: 'api.lucent.ai/xray',
          history: ['api.lucent.ai/xray'],
          histIdx: 0,
          trState: 'off',
          hibernated: true
        }
      ],
      activeTabId: 't1',
      splitTabId: null,
      aiOpen: false,
      aiMessages: [
        {
          role: 'assistant',
          text: '你好，我是 Lucent Tri-Brain 助手。你可以让我总结当前网页、提取结构化表格、开启双语对照缓存，或直接点击上方「启动 Ego 接管」观看 AI 自动操作网页。'
        }
      ],
      shelfOpen: false,
      shelfItems: [
        { type: 'link', text: 'https://github.com/wenhpoe/lucent-browser' },
        { type: 'clip', text: 'AES-256-GCM + PBKDF2-SHA256 端到端加密同步配置' },
        { type: 'img', text: 'Lucent-Architecture-LongCapture.png (已打马赛克)' }
      ],
      powerOpen: false,
      deckOpen: false,
      cmdOpen: false,
      trCache: new Set(), // remembers cached pageKeys to demonstrate 0ms Tier-2 reload hits!
      shieldCount: 2,
      cookieDismissed: false,
      focusSeconds: 0,
      focusTimer: null,
      ambientMode: null,
      ego: {
        active: false,
        userTakeover: false,
        stepIdx: 0,
        timer: null,
        steps: [
          { x: 24, y: 34, ref: '@11', label: '正在识别 @11 语义快照...' },
          { x: 56, y: 50, ref: '@14', label: '正在点击 @14 校验发布产物...' },
          { x: 38, y: 66, ref: '@19', label: 'X-Ray 捕获接口 JSON · 200 OK' }
        ]
      },
      xrayMockEnabled: false,
      xrayResponse: null,
      ntMode: 'search',
      sbToastTimer: null
    }

    const $ = (sel) => modal.querySelector(sel)

    function sbToast(msg) {
      const el = $('#sb-toast')
      if (!el) return
      el.textContent = msg
      el.classList.add('show')
      clearTimeout(sb.sbToastTimer)
      sb.sbToastTimer = setTimeout(() => el.classList.remove('show'), 2300)
    }

    function getTab(id = sb.activeTabId) {
      return sb.tabs.find((t) => t.id === id) || sb.tabs[0]
    }

    function getPage(pageKey) {
      if (DEMO_PAGES[pageKey]) return DEMO_PAGES[pageKey]
      return {
        title: pageKey.replace(/^https?:\/\//, '').slice(0, 26),
        url: pageKey.includes('://') ? pageKey : `https://${pageKey}`,
        container: 'work',
        kind: 'custom',
        query: pageKey
      }
    }

    function navigateTab(tab, rawInput) {
      const q = String(rawInput || '').trim()
      if (!q) return
      let key = q
      if (/^lucent:\/\/settings/i.test(q) || q === '设置') key = 'lucent://settings'
      else if (/^lucent:\/\/newtab/i.test(q) || q === '新标签页') key = 'lucent://newtab'
      else if (/docs\.lucent/i.test(q) || /文档|翻译/i.test(q)) key = 'docs.lucent.ai'
      else if (/github/i.test(q)) key = 'github.com/wenhpoe/lucent-browser'
      else if (/xray|api/i.test(q)) key = 'api.lucent.ai/xray'

      tab.history = tab.history.slice(0, tab.histIdx + 1)
      tab.history.push(key)
      tab.histIdx = tab.history.length - 1
      tab.pageKey = key
      tab.hibernated = false
      tab.trState = 'off'
      sb.deckOpen = false
      sb.powerOpen = false
      renderAll()
    }

    function createTab(pageKey = 'lucent://newtab', activate = true) {
      const id = `t${++tabSeq}`
      const tab = {
        id,
        pageKey,
        history: [pageKey],
        histIdx: 0,
        trState: 'off',
        hibernated: false
      }
      sb.tabs.push(tab)
      if (activate) {
        sb.activeTabId = id
        sb.deckOpen = false
      }
      renderAll()
      return tab
    }

    function closeTab(id) {
      if (sb.tabs.length <= 1) {
        const only = sb.tabs[0]
        only.pageKey = 'lucent://newtab'
        only.trState = 'off'
        renderAll()
        return
      }
      const idx = sb.tabs.findIndex((t) => t.id === id)
      if (idx < 0) return
      sb.tabs.splice(idx, 1)
      if (sb.splitTabId === id) sb.splitTabId = null
      if (sb.activeTabId === id) {
        sb.activeTabId = sb.tabs[Math.max(0, idx - 1)].id
      }
      renderAll()
    }

    function toggleTranslate(forceRefresh = false) {
      const tab = getTab()
      const page = getPage(tab.pageKey)
      if (page.kind === 'newtab' || page.kind === 'settings') {
        sbToast('内置页面无需翻译 — 正在为你切到英文文档页演示双语缓存！')
        const docTab = sb.tabs.find((t) => t.pageKey === 'docs.lucent.ai') || createTab('docs.lucent.ai', true)
        sb.activeTabId = docTab.id
        sb.deckOpen = false
        renderAll()
        setTimeout(() => toggleTranslate(false), 180)
        return
      }

      if (forceRefresh) {
        sb.trCache.delete(tab.pageKey)
        tab.trState = 'off'
      }

      if (tab.trState === 'on') {
        tab.trState = 'hidden'
        sbToast('已隐藏双语对照（译文已缓存，再次点击 0ms 秒开）')
        renderAll()
        return
      }

      if (tab.trState === 'hidden') {
        tab.trState = 'on'
        sbToast('⚡ 已秒速恢复双语对照（一级缓存命中 · 0ms）')
        renderAll()
        return
      }

      // Check Tier-2 persistent cache
      if (!forceRefresh && sb.trCache.has(tab.pageKey)) {
        tab.trState = 'on'
        sbToast('⚡ 已完成双语对照（全部命中本地 LRU 缓存 · 0ms · 零网络请求）')
        renderAll()
        return
      }

      // Simulate first-time translation then persist into Tier-2 cache
      sbToast(forceRefresh ? '正在强制重新翻译并刷新缓存...' : '正在调用双引擎进行双语对照翻译...')
      setTimeout(() => {
        tab.trState = 'on'
        sb.trCache.add(tab.pageKey)
        sbToast(
          forceRefresh
            ? '已完成强制重译并更新本地缓存（4 段 · AI 模型）'
            : '已完成双语对照翻译（4 段 · 已写入本地缓存，刷新后 0ms 秒出）'
        )
        renderAll()
      }, 420)
    }

    function sendAiPrompt(promptText) {
      const q = String(promptText || '').trim()
      if (!q) return
      sb.aiOpen = true
      sb.aiMessages.push({ role: 'user', text: q })
      const tab = getTab()
      const page = getPage(tab.pageKey)

      let reply = ''
      if (/ego|接管|自动/i.test(q)) {
        reply = '已为你激活 Ego 级后台空间接管演示！注意观察页面蓝色呼吸边框与自动移动的虚拟光标，随时可点击底部「接管」收回控制权。'
        startEgoDemo()
      } else if (/表格|excel|csv|提取/i.test(q)) {
        reply =
          '已自动识别当前页结构化数据并生成导出预览：\n• 模块：两级双语缓存 | 延迟：0ms | 引擎：DeepSeek + 免配兜底\n• 模块：Ego MCP 接管 | 模式：后台独立空间 | 安全：人工接管护栏\n• 模块：跨端云同步 | 加密：AES-256-GCM | 节点：GitHub / WebDAV'
      } else if (/双语|翻译/i.test(q)) {
        reply = '已为你一键触发沉浸式双语对照翻译，你可以再次点击顶栏「文」按钮体验 0ms 秒切隐藏与本地缓存命中！'
        toggleTranslate(false)
      } else {
        reply = `基于当前页面「${page.title}」，Lucent Tri-Brain 已提炼核心要点：\n1. 本地优先架构：书签、密码库与双语缓存均留存本地设备，零云端追踪。\n2. 极致轻盈交互：点击顶栏「◈ 百宝箱」可立即体验分屏、磁吸中转台、番茄钟白噪音与隐私盾。`
      }

      sb.aiMessages.push({ role: 'assistant', text: '' })
      renderAll()
      const msgIdx = sb.aiMessages.length - 1
      let pos = 0
      const step = () => {
        pos += 6
        sb.aiMessages[msgIdx].text = reply.slice(0, pos)
        renderAiSidebar()
        if (pos < reply.length) {
          requestAnimationFrame(step)
        }
      }
      requestAnimationFrame(step)
    }

    function startEgoDemo() {
      stopEgoDemo(true)
      const tab = getTab()
      if (tab.pageKey === 'lucent://newtab') {
        const docTab = sb.tabs.find((t) => t.pageKey === 'docs.lucent.ai') || createTab('docs.lucent.ai', true)
        sb.activeTabId = docTab.id
      }
      sb.deckOpen = false
      sb.powerOpen = false
      sb.ego.active = true
      sb.ego.userTakeover = false
      sb.ego.stepIdx = 0
      sb.ego.timer = setInterval(() => {
        if (!sb.ego.active || sb.ego.userTakeover) return
        sb.ego.stepIdx = (sb.ego.stepIdx + 1) % sb.ego.steps.length
        renderEgoOverlay()
      }, 1900)
      renderAll()
    }

    function stopEgoDemo(silent = false) {
      if (sb.ego.timer) clearInterval(sb.ego.timer)
      sb.ego.timer = null
      sb.ego.active = false
      sb.ego.userTakeover = false
      if (!silent) {
        sbToast('已终止 Agent 任务，页面完全交还给您')
        renderAll()
      }
    }

    function toggleFocusTimer() {
      if (sb.focusTimer) {
        clearInterval(sb.focusTimer)
        sb.focusTimer = null
        sb.focusSeconds = 0
        sbToast('已结束专注番茄钟')
        renderAll()
        return
      }
      sb.focusSeconds = 25 * 60
      sb.focusTimer = setInterval(() => {
        if (sb.focusSeconds > 0) {
          sb.focusSeconds--
          const chip = $('#sb-focus-chip')
          if (chip) {
            const m = String(Math.floor(sb.focusSeconds / 60)).padStart(2, '0')
            const s = String(sb.focusSeconds % 60).padStart(2, '0')
            chip.textContent = `🍅 ${m}:${s}`
          }
        }
      }, 1000)
      sbToast('已开启 25 分钟专注守护（自动屏蔽摸鱼网站）')
      renderAll()
    }

    function renderPageContent(tab, isSplit = false) {
      const page = getPage(tab.pageKey)
      const trOn = tab.trState === 'on'
      if (page.kind === 'newtab') {
        const now = new Date()
        const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
        const dateStr = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
        return `
          <div class="sb-newtab">
            <div class="sb-nt-center">
              <div class="sb-nt-clock hero-legibility">${timeStr}</div>
              <div class="sb-nt-date hero-legibility">${dateStr} · 在线交互体验模式</div>
              <form class="sb-nt-form glass-elevated" data-nt-form="1">
                <div class="sb-nt-modes">
                  <button type="button" class="${sb.ntMode === 'search' ? 'on' : ''}" data-nt-mode="search">探索</button>
                  <button type="button" class="${sb.ntMode === 'ai' ? 'on' : ''}" data-nt-mode="ai">✨ AI</button>
                </div>
                <input type="text" data-nt-input="1" placeholder="${
                  sb.ntMode === 'ai'
                    ? '直接向 Lucent AI 提问（例如：总结功能 / 启动 Ego 接管）...'
                    : '输入网址或点下方卡片快速体验（如 docs.lucent.ai / github）...'
                }" />
                <button type="submit" class="sb-nt-submit">↑</button>
              </form>
              <div class="sb-nt-quick">
                <button type="button" class="sb-quick-card glass-surface" data-nav-go="docs.lucent.ai">
                  <strong>文 双语缓存演示页</strong>
                  <span>体验 0ms 隐藏/恢复与刷新命中缓存</span>
                </button>
                <button type="button" class="sb-quick-card glass-surface" data-nav-go="api.lucent.ai/xray">
                  <strong>⚡ X-Ray 接口重放</strong>
                  <span>切换本地 JSON Mock 并实时发请求</span>
                </button>
                <button type="button" class="sb-quick-card glass-surface" data-action="start-ego">
                  <strong>🤖 Ego AI 接管体验</strong>
                  <span>观看虚拟光标操作与一键人工接管</span>
                </button>
                <button type="button" class="sb-quick-card glass-surface" data-action="open-power">
                  <strong>◈ 打开 16 项百宝箱</strong>
                  <span>试用分屏、中转台与真实雨声白噪音</span>
                </button>
              </div>
            </div>
            <div class="sb-nt-dock glass-surface">
              <button type="button" title="⌘K 命令面板" data-action="open-cmd">⌘</button>
              <button type="button" title="双语文档页" data-nav-go="docs.lucent.ai">文</button>
              <button type="button" title="GitHub 仓库" data-nav-go="github.com/wenhpoe/lucent-browser">🐙</button>
              <button type="button" title="X-Ray 实验室" data-nav-go="api.lucent.ai/xray">⚡</button>
              <button type="button" title="全局标签总览" data-action="toggle-deck">⊞</button>
              <button type="button" title="百宝箱" data-action="open-power">◈</button>
              <button type="button" title="浏览器设置" data-nav-go="lucent://settings">⚙</button>
            </div>
          </div>
        `
      }

      if (page.kind === 'article') {
        const paragraphsHtml = page.paragraphs
          .map(
            ([en, zh]) => `
            <p class="sb-art-p">${en}</p>
            ${trOn ? `<div class="sb-art-tr">${zh}</div>` : ''}
          `
          )
          .join('')
        return `
          <div class="sb-page-scroll">
            <div class="sb-article glass-elevated">
              <div class="sb-art-bar">
                <span class="kbd">docs.lucent.ai · 工作容器</span>
                <div style="display:flex;gap:8px;align-items:center">
                  ${
                    trOn
                      ? `<span class="sb-badge-ok">⚡ ${sb.trCache.has(tab.pageKey) ? '已写入本地两级缓存' : '翻译完成'}</span>`
                      : ''
                  }
                  <button type="button" class="copy-mini" data-action="toggle-tr">
                    ${trOn ? '隐藏双语 (0ms)' : '一键双语对照翻译'}
                  </button>
                  <button type="button" class="copy-mini" data-action="clip-page">拖入中转台</button>
                </div>
              </div>
              <h2>${page.heading}</h2>
              ${trOn ? `<div class="sb-art-tr" style="font-weight:600">${page.headingZh}</div>` : ''}
              ${paragraphsHtml}
              ${
                !sb.cookieDismissed && !isSplit
                  ? `<div class="sb-cookie-banner glass-surface">
                      <div>
                        <strong>Cookie 隐私弹窗演示</strong>
                        <div style="font-size:12px;color:var(--text-secondary)">点击右侧按钮体验 Lucent 隐私盾自动拒绝并清除弹窗</div>
                      </div>
                      <button type="button" class="porcelain-btn" style="height:30px;font-size:12px" data-action="shield-cookie">🛡️ 隐私盾一键消除</button>
                    </div>`
                  : ''
              }
            </div>
          </div>
        `
      }

      if (page.kind === 'github') {
        return `
          <div class="sb-page-scroll">
            <div class="sb-article glass-elevated">
              <div class="sb-art-bar">
                <span class="kbd">github.com/wenhpoe/lucent-browser · 个人容器</span>
                <a class="copy-mini" href="https://github.com/wenhpoe/lucent-browser" target="_blank" rel="noopener noreferrer">在真实 GitHub 打开 ↗</a>
              </div>
              <h2>wenhpoe / lucent-browser</h2>
              ${trOn ? '<div class="sb-art-tr">Lucent Browser 开源仓库 — 本地优先 AI 原生液态玻璃桌面浏览器</div>' : ''}
              <p class="sb-art-p">Local-first AI-native desktop browser with Optical Glass 2.0, Tri-Brain AI workflows, Ego-style MCP background spaces, 16 Power Suite tools, and end-to-end encrypted cross-device sync.</p>
              ${
                trOn
                  ? '<div class="sb-art-tr">采用 Optical Glass 2.0、三脑 AI 协同、Ego 级 MCP 后台空间、16 项超级百宝箱与端到端加密同步的本地优先桌面浏览器。</div>'
                  : ''
              }
              <div class="sb-repo-grid">
                <div class="sb-repo-cell"><span>Release</span><strong>v1.2.0 三端正式版</strong></div>
                <div class="sb-repo-cell"><span>Platforms</span><strong>Windows · macOS arm64/x64</strong></div>
                <div class="sb-repo-cell"><span>Stack</span><strong>Electron 39 · React 19 · TS</strong></div>
              </div>
              <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap">
                <a class="porcelain-btn" href="#download" data-action="close-and-download">前往下载三端安装包 ↓</a>
                <button type="button" class="ghost-pill" data-action="ask-summarize">✨ 让 AI 总结本仓库</button>
              </div>
            </div>
          </div>
        `
      }

      if (page.kind === 'xray') {
        const respObj =
          sb.xrayResponse ||
          (sb.xrayMockEnabled
            ? {
                status: 200,
                source: 'Lucent CDP Local Mock Rule',
                latencyMs: 1,
                body: { user: 'Lucent Power User', tier: 'Pro (Mocked Locally)', sync: 'AES-256-GCM' }
              }
            : {
                status: 200,
                source: 'Live Origin Response',
                latencyMs: 48,
                body: { service: 'lucent-browser', version: '1.2.0', cachedTranslations: sb.trCache.size }
              })
        return `
          <div class="sb-page-scroll">
            <div class="sb-article glass-elevated">
              <div class="sb-art-bar">
                <span class="kbd">X-Ray HTTP Replay &amp; CDP Mock Lab</span>
                <div style="display:flex;gap:8px">
                  <button type="button" class="copy-mini" data-action="toggle-mock">
                    ${sb.xrayMockEnabled ? '🟢 本地 Mock 已启用' : '⚪ 启用本地 JSON Mock'}
                  </button>
                  <button type="button" class="porcelain-btn" style="height:28px;font-size:11.5px;padding:0 12px" data-action="replay-xray">▶ 重放请求</button>
                </div>
              </div>
              <div class="sb-xray-url glass-recessed">
                <span class="kbd">GET</span>
                <code>https://api.lucent.ai/v1/profile?env=demo</code>
                <span style="margin-left:auto;color:#34d399;font-size:12px;font-weight:600">${respObj.status} OK · ${respObj.latencyMs}ms</span>
              </div>
              <pre class="sb-xray-pre glass-recessed">${JSON.stringify(respObj, null, 2)}</pre>
            </div>
          </div>
        `
      }

      if (page.kind === 'settings') {
        const curTheme = document.documentElement.getAttribute('data-theme-mode') === 'dark' ? '液态曜石 (深色)' : '浅色光学玻璃'
        return `
          <div class="sb-page-scroll">
            <div class="sb-article glass-elevated">
              <div class="sb-art-bar">
                <span class="kbd">lucent://settings · 实时生效</span>
                <span class="kbd">当前模式：${curTheme}</span>
              </div>
              <h2>Lucent 浏览器偏好设置</h2>
              <div class="sb-set-row">
                <div>
                  <strong>艺术光影主题（实时同步整站与沙盒）</strong>
                  <div style="font-size:12px;color:var(--text-secondary)">点击切换 Lucent 4 套原生 3D 丝绸光学主题</div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button type="button" class="copy-mini" data-sb-theme="graphite">液态曜石</button>
                  <button type="button" class="copy-mini" data-sb-theme="alabaster">极境湖光</button>
                  <button type="button" class="copy-mini" data-sb-theme="mist">霞光冰川</button>
                  <button type="button" class="copy-mini" data-sb-theme="sage">松烟流玉</button>
                </div>
              </div>
              <div class="sb-set-row">
                <div>
                  <strong>双语翻译本地缓存</strong>
                  <div style="font-size:12px;color:var(--text-secondary)">当前体验会话已缓存 ${sb.trCache.size} 个页面（约 ${sb.trCache.size * 4} 段）</div>
                </div>
                <button type="button" class="copy-mini" data-action="clear-tr-cache">清空翻译缓存</button>
              </div>
              <div class="sb-set-row">
                <div>
                  <strong>主动隐私防追踪盾</strong>
                  <div style="font-size:12px;color:var(--text-secondary)">已拦截追踪器与 Cookie 弹窗：${sb.shieldCount} 次</div>
                </div>
                <span class="sb-badge-ok">🛡️ 保护中</span>
              </div>
            </div>
          </div>
        `
      }

      return `
        <div class="sb-page-scroll">
          <div class="sb-article glass-elevated">
            <div class="sb-art-bar"><span class="kbd">Lucent 即时搜索</span></div>
            <h2>关于「${page.query}」的探索结果</h2>
            <p class="sb-art-p">这是 Lucent 官网内置的免安装交互沙盒。下载桌面版 Lucent Browser 后，地址栏可直连全网页面、深度 AI 调研与本地语义历史记忆。</p>
            <div style="margin-top:14px;display:flex;gap:8px">
              <button type="button" class="porcelain-btn" data-action="ask-custom" data-q="${page.query.replace(/"/g, '&quot;')}">✨ 改用 Lucent AI 回答</button>
              <button type="button" class="ghost-pill" data-nav-go="docs.lucent.ai">打开双语演示文档</button>
            </div>
          </div>
        </div>
      `
    }

    function renderAiSidebar() {
      const box = $('#sb-ai-messages')
      if (!box) return
      box.innerHTML = sb.aiMessages
        .map(
          (m) => `
          <div class="sb-ai-msg ${m.role}">
            ${m.text.replace(/\n/g, '<br />')}
          </div>
        `
        )
        .join('')
      box.scrollTop = box.scrollHeight
    }

    function renderEgoOverlay() {
      const ov = $('#sb-ego-overlay')
      if (!ov) return
      ov.classList.toggle('active', sb.ego.active)
      ov.classList.toggle('user-control', sb.ego.userTakeover)
      if (!sb.ego.active) return

      const st = sb.ego.steps[sb.ego.stepIdx]
      const cursor = $('#sb-ego-cursor')
      const label = $('#sb-ego-cursor-label')
      const hudTitle = $('#sb-ego-hud-title')
      const hudSub = $('#sb-ego-hud-sub')
      const takeBtn = $('#sb-ego-take')

      if (cursor) {
        cursor.style.display = sb.ego.userTakeover ? 'none' : 'flex'
        cursor.style.left = `${st.x}%`
        cursor.style.top = `${st.y}%`
      }
      if (label) label.textContent = st.label
      if (hudTitle) hudTitle.textContent = sb.ego.userTakeover ? '已交还给您控制' : `正在执行任务 · ${st.ref}`
      if (hudSub) hudSub.textContent = sb.ego.userTakeover ? '您现在可以自由点击与输入' : 'Agent 正在控制 · 已防误触锁定'
      if (takeBtn) takeBtn.textContent = sb.ego.userTakeover ? '交还给 Agent' : '接管'
    }

    function renderAll() {
      const active = getTab()
      const activePage = getPage(active.pageKey)

      // 1. Tabs strip
      const tabStrip = $('#sb-tabs')
      if (tabStrip) {
        tabStrip.innerHTML =
          sb.tabs
            .map((t) => {
              const p = getPage(t.pageKey)
              const cls = [
                'sb-tab',
                t.id === sb.activeTabId ? 'active' : '',
                p.container === 'work' ? 'c-work' : p.container === 'personal' ? 'c-personal' : ''
              ]
                .filter(Boolean)
                .join(' ')
              return `
                <div class="${cls}" data-switch-tab="${t.id}">
                  <span class="sb-tab-title">${t.hibernated ? '☾ ' : ''}${p.title}</span>
                  <button type="button" class="sb-tab-close" data-close-tab="${t.id}" title="关闭标签">×</button>
                </div>
              `
            })
            .join('') +
          `<button type="button" class="sb-tab-add" data-action="new-tab" title="新建标签页">+</button>`
      }

      // 2. Address bar & nav state
      const urlInput = $('#sb-url-input')
      if (urlInput && document.activeElement !== urlInput) {
        urlInput.value = activePage.url
      }
      const trBtn = $('#sb-tr-btn')
      if (trBtn) trBtn.classList.toggle('active', active.trState === 'on')
      const aiBtn = $('#sb-ai-btn')
      if (aiBtn) aiBtn.classList.toggle('active', sb.aiOpen)
      const focusChip = $('#sb-focus-chip')
      if (focusChip) {
        focusChip.style.display = sb.focusSeconds > 0 ? 'inline-flex' : 'none'
      }

      // 3. Main Viewport (Deck Overview vs Live Webpage / Split View)
      const viewport = $('#sb-viewport')
      if (viewport) {
        if (sb.deckOpen) {
          viewport.innerHTML = `
            <div class="sb-deck">
              <div class="sb-deck-head">
                <div>
                  <strong>全局标签总览 · Tab Deck</strong>
                  <span style="font-size:12px;color:var(--text-muted);margin-left:8px">共 ${sb.tabs.length} 个标签 · 点击卡片秒切或一键休眠省内存</span>
                </div>
                <div style="display:flex;gap:8px">
                  <button type="button" class="copy-mini" data-action="hibernate-bg">☾ 一键休眠后台标签</button>
                  <button type="button" class="porcelain-btn" style="height:30px;font-size:12px" data-action="toggle-deck">返回当前页</button>
                </div>
              </div>
              <div class="sb-deck-cards">
                ${sb.tabs
                  .map((t) => {
                    const p = getPage(t.pageKey)
                    return `
                      <div class="sb-deck-card glass-surface ${t.id === sb.activeTabId ? 'active' : ''}" data-switch-tab="${t.id}">
                        <div style="display:flex;justify-content:space-between;align-items:center">
                          <span class="kbd">${t.hibernated ? '☾ 已休眠 · 0 MB' : '⚡ 活跃中'}</span>
                          <button type="button" class="sb-tab-close" data-close-tab="${t.id}">×</button>
                        </div>
                        <h4>${p.title}</h4>
                        <div class="sb-deck-url">${p.url}</div>
                      </div>
                    `
                  })
                  .join('')}
              </div>
            </div>
          `
        } else if (sb.splitTabId && sb.splitTabId !== sb.activeTabId) {
          const splitTab = getTab(sb.splitTabId)
          viewport.innerHTML = `
            <div class="sb-split-view">
              <div class="sb-split-pane">${renderPageContent(active, true)}</div>
              <div class="sb-split-pane">
                <div class="sb-split-bar">
                  <span>分屏对照：${getPage(splitTab.pageKey).title}</span>
                  <button type="button" class="copy-mini" data-action="close-split">退出分屏</button>
                </div>
                ${renderPageContent(splitTab, true)}
              </div>
            </div>
          `
        } else {
          viewport.innerHTML = renderPageContent(active, false)
        }
      }

      // 4. Right side panels: AI Copilot & Magnetic Drop Shelf
      const aiPane = $('#sb-ai-pane')
      if (aiPane) aiPane.classList.toggle('open', sb.aiOpen)
      renderAiSidebar()

      const shelfPane = $('#sb-shelf-pane')
      if (shelfPane) {
        shelfPane.classList.toggle('open', sb.shelfOpen)
        const shelfList = $('#sb-shelf-list')
        if (shelfList) {
          shelfList.innerHTML = sb.shelfItems
            .map(
              (it, idx) => `
              <div class="sb-shelf-item">
                <span>${it.type === 'link' ? '🔗' : it.type === 'img' ? '🖼' : '📋'} ${it.text}</span>
                <button type="button" class="sb-tab-close" data-del-shelf="${idx}">×</button>
              </div>
            `
            )
            .join('')
        }
      }

      // 5. Power Hub Popover
      const powerPop = $('#sb-power-pop')
      if (powerPop) {
        powerPop.classList.toggle('open', sb.powerOpen)
        const splitBtn = $('#sb-pow-split')
        if (splitBtn) splitBtn.textContent = sb.splitTabId ? '退出双栏分屏' : '开启双栏分屏'
        const focusBtn = $('#sb-pow-focus')
        if (focusBtn) focusBtn.textContent = sb.focusTimer ? '停止专注番茄钟' : '开启 25m 专注钟'
        modal.querySelectorAll('[data-ambient]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-ambient') === sb.ambientMode)
        })
      }

      // 6. Command Palette
      const cmdPop = $('#sb-cmd-pop')
      if (cmdPop) cmdPop.classList.toggle('open', sb.cmdOpen)

      // 7. Ego Overlay
      renderEgoOverlay()
    }

    function syncSandboxSilk() {
      const silk = document.getElementById('silk-layer')?.style.backgroundImage
      const bg = $('#sb-silk-bg')
      if (bg && silk) bg.style.backgroundImage = silk
    }

    function openSandbox(initialAction) {
      sb.open = true
      syncSandboxSilk()
      modal.classList.add('open')
      document.body.style.overflow = 'hidden'
      if (initialAction === 'ego') startEgoDemo()
      else if (initialAction === 'bilingual') {
        const docTab = sb.tabs.find((t) => t.pageKey === 'docs.lucent.ai') || createTab('docs.lucent.ai', true)
        sb.activeTabId = docTab.id
        renderAll()
        setTimeout(() => toggleTranslate(false), 180)
      } else if (initialAction === 'cmd') {
        sb.cmdOpen = true
        renderAll()
        setTimeout(() => $('#sb-cmd-input')?.focus(), 50)
      } else {
        renderAll()
      }
    }

    function closeSandbox() {
      sb.open = false
      stopEgoDemo(true)
      ambient.stop()
      sb.ambientMode = null
      modal.classList.remove('open')
      document.body.style.overflow = ''
    }

    // Event delegation inside Sandbox Modal
    modal.addEventListener('click', (e) => {
      const target = e.target.closest('button, [data-switch-tab], [data-nav-go], [data-action], [data-sb-theme]')
      if (!target) {
        if (e.target === modal) closeSandbox()
        return
      }

      const closeId = target.getAttribute('data-close-tab')
      if (closeId) {
        e.stopPropagation()
        closeTab(closeId)
        return
      }

      const delShelf = target.getAttribute('data-del-shelf')
      if (delShelf !== null) {
        sb.shelfItems.splice(Number(delShelf), 1)
        renderAll()
        return
      }

      const switchId = target.getAttribute('data-switch-tab')
      if (switchId) {
        sb.activeTabId = switchId
        const t = getTab(switchId)
        t.hibernated = false
        sb.deckOpen = false
        renderAll()
        return
      }

      const navGo = target.getAttribute('data-nav-go')
      if (navGo) {
        navigateTab(getTab(), navGo)
        return
      }

      const ntMode = target.getAttribute('data-nt-mode')
      if (ntMode) {
        sb.ntMode = ntMode
        renderAll()
        return
      }

      const sbTheme = target.getAttribute('data-sb-theme')
      if (sbTheme) {
        document.querySelector(`[data-theme-pick="${sbTheme}"]`)?.click()
        setTimeout(() => {
          syncSandboxSilk()
          renderAll()
        }, 40)
        return
      }

      const amb = target.getAttribute('data-ambient')
      if (amb) {
        sb.ambientMode = ambient.toggle(amb)
        sbToast(sb.ambientMode ? `🎧 已开启 Web Audio 零素材白噪音（${target.textContent}）` : '已关闭环境白噪音')
        renderAll()
        return
      }

      const action = target.getAttribute('data-action')
      if (!action) return

      if (action === 'close-sandbox') closeSandbox()
      else if (action === 'close-and-download') {
        closeSandbox()
        document.getElementById('download')?.scrollIntoView({ behavior: 'smooth' })
      } else if (action === 'new-tab') createTab('lucent://newtab', true)
      else if (action === 'back') {
        const t = getTab()
        if (t.histIdx > 0) {
          t.histIdx--
          t.pageKey = t.history[t.histIdx]
          t.trState = 'off'
          renderAll()
        }
      } else if (action === 'forward') {
        const t = getTab()
        if (t.histIdx < t.history.length - 1) {
          t.histIdx++
          t.pageKey = t.history[t.histIdx]
          t.trState = 'off'
          renderAll()
        }
      } else if (action === 'reload') {
        const t = getTab()
        t.trState = 'off'
        sbToast(
          sb.trCache.has(t.pageKey)
            ? '已刷新页面（再次点击「文」将 0ms 命中本地持久化翻译缓存）'
            : '已刷新当前页面'
        )
        renderAll()
      } else if (action === 'toggle-tr') toggleTranslate(e.shiftKey)
      else if (action === 'toggle-ai') {
        sb.aiOpen = !sb.aiOpen
        sb.powerOpen = false
        renderAll()
      } else if (action === 'toggle-deck') {
        sb.deckOpen = !sb.deckOpen
        sb.powerOpen = false
        renderAll()
      } else if (action === 'open-power') {
        sb.powerOpen = !sb.powerOpen
        renderAll()
      } else if (action === 'toggle-shelf') {
        sb.shelfOpen = !sb.shelfOpen
        sb.powerOpen = false
        renderAll()
      } else if (action === 'toggle-split') {
        if (sb.splitTabId) {
          sb.splitTabId = null
          sbToast('已退出双栏分屏')
        } else {
          const other = sb.tabs.find((t) => t.id !== sb.activeTabId) || createTab('api.lucent.ai/xray', false)
          sb.splitTabId = other.id
          sb.deckOpen = false
          sbToast(`已开启双栏真分屏（对照 ${getPage(other.pageKey).title}）`)
        }
        sb.powerOpen = false
        renderAll()
      } else if (action === 'close-split') {
        sb.splitTabId = null
        renderAll()
      } else if (action === 'toggle-focus') {
        toggleFocusTimer()
        sb.powerOpen = false
      } else if (action === 'open-cmd') {
        sb.cmdOpen = !sb.cmdOpen
        sb.powerOpen = false
        renderAll()
        if (sb.cmdOpen) setTimeout(() => $('#sb-cmd-input')?.focus(), 40)
      } else if (action === 'start-ego') {
        sb.powerOpen = false
        startEgoDemo()
      } else if (action === 'ego-takeover') {
        sb.ego.userTakeover = !sb.ego.userTakeover
        renderEgoOverlay()
        sbToast(sb.ego.userTakeover ? '您已接管页面控制权' : '已交还给 Agent 继续执行')
      } else if (action === 'ego-stop') {
        stopEgoDemo(false)
      } else if (action === 'shield-cookie') {
        sb.cookieDismissed = true
        sb.shieldCount++
        sbToast('🛡️ 隐私盾已自动拒绝并移除 Cookie 弹窗')
        renderAll()
      } else if (action === 'clip-page') {
        const p = getPage(getTab().pageKey)
        sb.shelfItems.unshift({ type: 'link', text: `${p.title} · ${p.url}` })
        sb.shelfOpen = true
        sbToast('已收入磁吸拖拽中转台')
        renderAll()
      } else if (action === 'hibernate-bg') {
        let count = 0
        for (const t of sb.tabs) {
          if (t.id !== sb.activeTabId && !t.hibernated) {
            t.hibernated = true
            count++
          }
        }
        sbToast(count > 0 ? `☾ 已休眠 ${count} 个后台标签，预计释放 ${count * 85} MB 内存` : '所有后台标签均已处于休眠状态')
        renderAll()
      } else if (action === 'toggle-mock') {
        sb.xrayMockEnabled = !sb.xrayMockEnabled
        sb.xrayResponse = null
        sbToast(sb.xrayMockEnabled ? '已启用 CDP 本地 JSON Mock 拦截' : '已切换回真实源站响应')
        renderAll()
      } else if (action === 'replay-xray') {
        sb.xrayResponse = sb.xrayMockEnabled
          ? {
              status: 200,
              replayedAt: new Date().toLocaleTimeString(),
              source: 'Lucent CDP Local Mock Rule',
              latencyMs: 1,
              body: { mocked: true, ok: true, message: '无需改后端代码，前端即时联调！' }
            }
          : {
              status: 200,
              replayedAt: new Date().toLocaleTimeString(),
              source: 'Live Origin Replay',
              latencyMs: Math.floor(32 + Math.random() * 28),
              body: { service: 'lucent-browser', version: '1.2.0', cachedPages: sb.trCache.size }
            }
        sbToast('⚡ 已重放 HTTP 请求并捕获响应 JSON')
        renderAll()
      } else if (action === 'clear-tr-cache') {
        const n = sb.trCache.size
        sb.trCache.clear()
        sbToast(`已清空沙盒双语缓存（共 ${n} 个页面）`)
        renderAll()
      } else if (action === 'ask-summarize') sendAiPrompt('总结当前页要点')
      else if (action === 'ask-extract') sendAiPrompt('提取页面结构化表格为 CSV')
      else if (action === 'ask-custom') sendAiPrompt(target.getAttribute('data-q') || '介绍 Lucent Browser')
      else if (action === 'screenshot-demo') {
        sb.powerOpen = false
        sb.shelfItems.unshift({
          type: 'img',
          text: `长截图_${getPage(getTab().pageKey).title}_${new Date().toLocaleTimeString()}.png`
        })
        sb.shelfOpen = true
        sbToast('📸 已完成整页长截图并自动存入右侧中转台')
        renderAll()
      }
    })

    // Forms inside sandbox (Omnibox, NewTab Search, AI Input)
    modal.addEventListener('submit', (e) => {
      e.preventDefault()
      if (e.target.id === 'sb-url-form') {
        const inp = $('#sb-url-input')
        if (inp) navigateTab(getTab(), inp.value)
      } else if (e.target.getAttribute('data-nt-form') === '1') {
        const inp = e.target.querySelector('[data-nt-input]')
        const val = inp?.value?.trim() || ''
        if (!val) return
        if (sb.ntMode === 'ai') sendAiPrompt(val)
        else navigateTab(getTab(), val)
      } else if (e.target.id === 'sb-ai-form') {
        const inp = $('#sb-ai-input')
        if (inp && inp.value.trim()) {
          sendAiPrompt(inp.value.trim())
          inp.value = ''
        }
      }
    })

    // Sandbox Command Palette live evaluator
    const cmdInput = $('#sb-cmd-input')
    const cmdOut = $('#sb-cmd-out')
    if (cmdInput && cmdOut) {
      const rates = { usd: 7.24, eur: 7.82, jpy: 0.048, gbp: 9.18 }
      cmdInput.addEventListener('input', () => {
        const q = cmdInput.value.trim()
        if (!q) {
          cmdOut.textContent = '输入算式、100 usd、uuid，或点击下方快捷操作'
          return
        }
        if (/^uuid$/i.test(q)) {
          cmdOut.textContent = `UUID: ${crypto.randomUUID ? crypto.randomUUID() : '7c9e6679-7425-40de'}`
          return
        }
        const fx = q.match(/^(\d+(?:\.\d+)?)\s*(usd|eur|jpy|gbp)$/i)
        if (fx) {
          cmdOut.textContent = `${fx[1]} ${fx[2].toUpperCase()} ≈ ¥ ${(Number(fx[1]) * rates[fx[2].toLowerCase()]).toFixed(2)}`
          return
        }
        const m = safeMath(q)
        if (m !== null) {
          cmdOut.textContent = `计算结果：${m}`
          return
        }
        cmdOut.textContent = `按 Enter 打开「${q}」`
      })
      cmdInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && cmdInput.value.trim()) {
          const q = cmdInput.value.trim()
          if (safeMath(q) === null && !/^uuid$/i.test(q) && !/^\d+(\.\d+)?\s*(usd|eur|jpy|gbp)$/i.test(q)) {
            sb.cmdOpen = false
            navigateTab(getTab(), q)
            cmdInput.value = ''
          }
        }
      })
    }

    // Keyboard shortcuts when sandbox is open (Esc / Ctrl+K / Ctrl+B)
    window.addEventListener('keydown', (e) => {
      if (!sb.open) return
      if (e.key === 'Escape') {
        if (sb.cmdOpen) {
          sb.cmdOpen = false
          renderAll()
        } else if (sb.powerOpen) {
          sb.powerOpen = false
          renderAll()
        } else {
          closeSandbox()
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        sb.cmdOpen = !sb.cmdOpen
        renderAll()
        if (sb.cmdOpen) setTimeout(() => $('#sb-cmd-input')?.focus(), 40)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        sb.aiOpen = !sb.aiOpen
        renderAll()
      }
    })

    // Sync silk when site theme orbs are clicked
    document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTimeout(syncSandboxSilk, 40)
      })
    })

    return { openSandbox, closeSandbox }
  }

  function boot() {
    const api = createSandbox()
    if (!api) return
    document.querySelectorAll('[data-open-sandbox]').forEach((trigger) => {
      trigger.addEventListener('click', (e) => {
        e.preventDefault()
        api.openSandbox(trigger.getAttribute('data-open-sandbox') || 'newtab')
      })
    })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot)
  } else {
    boot()
  }
})()
