(() => {
  const REPO = 'wenhpoe/lucent-browser'
  const FALLBACK_VERSION = 'v1.2.0'

  const state = {
    lang: 'zh',
    platform: 'win',
    releaseTag: FALLBACK_VERSION,
    assets: {
      win: {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-Setup-1.2.0.exe`,
        size: 135840244
      },
      'mac-arm64': {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-1.2.0-mac-arm64.dmg`,
        size: 121631289
      },
      'mac-x64': {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-1.2.0-mac-x64.dmg`,
        size: 126344868
      }
    }
  }

  const POWER_SUITE = [
    {
      cat: 'capture',
      emoji: '📸',
      kbd: 'Alt+⇧+F',
      zh: ['长截图 & 马赛克标注画板', '可视区与自动滚屏长图拼接，内置箭头、方框、马赛克打码与套壳导出 PNG。'],
      en: ['Full-Page Screenshot & Annotator', 'Auto-scroll long capture with arrow, box, pixelate mosaic blur, and shadowed PNG export.']
    },
    {
      cat: 'capture',
      emoji: '🧲',
      kbd: 'Alt+⇧+D',
      zh: ['磁吸拖拽中转台 & 剪贴板历史', '贴边吸附实时暂存图片、链接、文本与剪贴板历史，跨标签自由拖入拖出。'],
      en: ['Magnetic Drop Shelf & Clipboard', 'Edge-docked shelf to drag images, links, and clipboard history across live webpages.']
    },
    {
      cat: 'capture',
      emoji: '⊞',
      kbd: '4-Grid',
      zh: ['多格自由平铺工作台', '双列、双行、三栏、四宫格原生 WebContentsView 实时平铺，支持保存布局预设。'],
      en: ['Multi-Tile Live Workspace', '2-col, 2-row, 3-pane, and 4-grid live view tiling with reusable layout presets.']
    },
    {
      cat: 'capture',
      emoji: '🪟',
      kbd: 'Alt+⇧+M',
      zh: ['置顶悬浮小窗 & 全局老板键', '复用登录态独立置顶悬浮（Web 画中画），配合 Alt+Shift+H 全局一键隐身。'],
      en: ['Always-on-Top Mini Window & Boss Key', 'Session-sharing floating Web PiP plus instant global hide/restore with Alt+Shift+H.']
    },
    {
      cat: 'reading',
      emoji: '🗄️',
      kbd: 'Offline',
      zh: ['防 404 本地离线永久归档', '将文章与图片内联为自包含单文件 HTML 永久收藏到本地，支持全文检索。'],
      en: ['Anti-404 Local Offline Archive', 'Saves articles with base64-inlined images into searchable self-contained HTML archives.']
    },
    {
      cat: 'privacy',
      emoji: '🌐',
      kbd: 'Space',
      zh: ['分空间独立代理与路由', '每个工作空间独立选择继承全局、直连或自定义代理，切换空间自动生效。'],
      en: ['Per-Space Proxy & Routing', 'Configure inherit, direct, or custom proxy per workspace with instant switching.']
    },
    {
      cat: 'privacy',
      emoji: '🪪',
      kbd: 'Isolated',
      zh: ['同站多账号隔离容器', '独立 Cookie/Storage 分区搭配彩色底线标识，同一网站多号同时在线不串号。'],
      en: ['Multi-Account Site Containers', 'Isolated storage partitions with colored tab underlines for simultaneous accounts.']
    },
    {
      cat: 'privacy',
      emoji: '🛡️',
      kbd: 'Shield',
      zh: ['主动隐私盾 & 自动拒 Cookie', '防 WebRTC IP 泄漏、Canvas 指纹噪声扰动，并自动消除网站 Cookie 同意弹窗。'],
      en: ['Privacy Shield & Cookie Dismisser', 'Blocks WebRTC IP leaks, adds Canvas noise, and auto-rejects cookie consent banners.']
    },
    {
      cat: 'reading',
      emoji: '🔊',
      kbd: '300%',
      zh: ['单标签音量增强 & 倍速记忆', 'Web Audio 增益突破 300% 音量上限，并按站点自动记忆视频播放倍速。'],
      en: ['300% Volume Boost & Speed Memory', 'Web Audio GainNode up to 300% per tab plus automatic per-domain playback speed.']
    },
    {
      cat: 'reading',
      emoji: '🎙️',
      kbd: 'Alt+⇧+R',
      zh: ['网页自然语音朗读 (TTS)', '自动提取正文逐段朗读，页面内同步高亮滚动，解放双眼听长文。'],
      en: ['Natural Voice Read Aloud (TTS)', 'Reads article paragraphs aloud with synchronized in-page highlight and auto-scroll.']
    },
    {
      cat: 'reading',
      emoji: '📰',
      kbd: 'RSS+AI',
      zh: ['内置 RSS / GitHub 阅读器 + 早报', '聚合博客与开源仓库更新，一键生成「3 分钟 AI 每日精选早报」。'],
      en: ['Built-in RSS & AI Morning Brief', 'Subscribe to blogs and GitHub Releases with 1-click 3-minute AI daily digests.']
    },
    {
      cat: 'reading',
      emoji: '🍅',
      kbd: 'Focus',
      zh: ['专注防沉迷 + 番茄钟 + 白噪音', '番茄钟期间屏蔽摸鱼网站，内置零素材 Web Audio 雨声 / 壁炉 / 咖啡馆白噪音。'],
      en: ['Focus Guard, Pomodoro & Ambience', 'Distraction blocklist, countdown timer, and zero-asset rain/fireplace/cafe soundscapes.']
    },
    {
      cat: 'dev',
      emoji: '🔬',
      kbd: 'X-Ray',
      zh: ['X-Ray 接口重放与本地 JSON Mock', '编辑 Header/Body 重放请求、复制 cURL，并基于 CDP 拦截返回本地 Mock 数据。'],
      en: ['X-Ray HTTP Replay & Local Mock', 'Edit and replay requests, copy as cURL, or mock JSON responses live via CDP Fetch.']
    },
    {
      cat: 'dev',
      emoji: '📱',
      kbd: 'CDP',
      zh: ['多设备响应式仿真 & 弱网限速', '一键切换 iPhone / iPad / Android 视口与 UA，支持模拟 3G 弱网或离线调试。'],
      en: ['Responsive Device & 3G Emulation', 'Instant iPhone/iPad/Android viewports, UA spoofing, and 3G/offline throttling.']
    },
    {
      cat: 'dev',
      emoji: '☁️',
      kbd: 'AES-256',
      zh: ['端到端加密跨端云同步', '本地 AES-256-GCM 加密，借由私有 GitHub / WebDAV 同步 Windows 与 MacBook。'],
      en: ['E2E Encrypted Cross-Device Sync', 'Local AES-256-GCM sync across Windows and macOS via private GitHub or WebDAV.']
    },
    {
      cat: 'dev',
      emoji: '⌘',
      kbd: 'Ctrl+K',
      zh: ['Raycast 级超级命令面板', '数学算式、实时汇率/单位换算、Base64/UUID 编解码、取色器与站点直达。'],
      en: ['Raycast-Grade Command Palette', 'Instant math, FX/unit converter, Base64/UUID tools, EyeDropper, and site bangs.']
    }
  ]

  const I18N = {
    zh: {
      'nav.preview': '交互预览',
      'nav.features': '核心架构',
      'nav.suite': '16 项百宝箱',
      'nav.mcp': 'MCP 接管',
      'nav.download': '下载中心',
      'nav.get': '免费下载',
      'hero.badge': '全新 16 项超级百宝箱与两级双语缓存上线 · 支持应用内一键更新',
      'hero.title1': '重新定义你的下一代',
      'hero.title2': '本地优先 AI 液态浏览器',
      'hero.subtitle':
        '融合 Apple 级液态玻璃美学、三脑 AI 深度引擎、Ego 级 MCP 后台空间接管与 16 项重度效率百宝箱。零云端窥探、休眠省内存，让 Windows 与 MacBook 无缝端到端加密同步。',
      'hero.dlDefault': '下载 Lucent Browser',
      'hero.allPlatforms': '查看全平台安装包',
      'hero.pill1': 'Windows & macOS (M1–M4 / Intel)',
      'hero.pill2': '开源免费 · 零遥测',
      'hero.pill3': '内置免配双语翻译 & 本地缓存',
      'hero.pill4': '应用内直连 GitHub 自动更新',
      'stage.tab1': 'AI 双语对照 & 浮窗',
      'stage.tab2': 'Ego 级 AI 接管',
      'stage.tab3': '多格平铺 & 磁吸中转台',
      'stage.tab4': 'Raycast 命令面板（可试玩）',
      'features.eyebrow': 'CORE ARCHITECTURE',
      'features.title': '不仅更快更好看，更是一座随身 AI 工作站',
      'features.desc': '从渲染架构、隐私隔离到 AI 深度协同，每一项细节都为高频重度使用者精心打磨。',
      'bento.1.title': 'Tri-Brain 三脑 AI 协同 + 零配置双语翻译',
      'bento.1.desc':
        '自由接入 DeepSeek、OpenAI 与本地 Ollama 语义向量。支持深度全网调研、结构化表格提取（一键导出 Excel/CSV）、视频字幕提炼跳转、行内幽灵写作（Alt+/），以及带「同页秒切 + 磁盘 LRU」两级本地缓存的沉浸双语对照翻译。',
      'bento.2.title': '多空间代理、容器隔离与隐私盾',
      'bento.2.desc':
        '每个工作空间可独立配置直连或代理；同站多账号容器使用独立分区，工作号与个人号永不串号；主动屏蔽 WebRTC IP 泄漏、扰动 Canvas 指纹并自动拒绝烦人的 Cookie 弹窗。',
      'bento.3.title': 'Windows ↔ MacBook 端到端加密同步',
      'bento.3.desc':
        '拒绝第三方服务器托管你的隐私。使用本地 AES-256-GCM + PBKDF2-SHA256 强加密，通过你自己的私有 GitHub 仓库、WebDAV 或本地网盘，安全同步书签、空间、自定义密码库与设置。',
      'bento.4.title': '为百个标签页设计的低内存与极速导航',
      'bento.4.desc':
        '后台休眠释放内存、分组卡片总览、侧边树形标签栏与可自由定制的单行液态工具栏。配合自动检测的 GitHub Releases 应用内静默更新，在 Windows 与 MacBook Air 上均保持丝滑流畅。',
      'suite.eyebrow': 'POWER SUITE v1.2',
      'suite.title': '16 项超级百宝箱，装进一个克制按钮',
      'suite.desc': '无需拼凑几十个拖慢速度的浏览器插件，按下 Alt+Shift+P 或点击顶栏百宝箱即可即开即用。',
      'mcp.title': '让你的 AI Agent 在后台空间里真正「操作网页」',
      'mcp.desc':
        'Lucent 原生内置 MCP Server（支持 Stdio 桥接与本地 HTTP），可一键接入 Antigravity、Claude、Codex 等 AI 工具。Agent 在隔离后台空间继承你的真实登录态执行调研与操作，绝不抢焦点；切换到该空间即可看到虚拟光标轨迹与 Ego 级接管条，随时一键接管或交还。',
      'dl.title': '立即下载 Lucent Browser',
      'dl.desc': '自动同步 GitHub 最新正式版本，安装后可在「设置 → 软件更新」中一键直连升级。',
      'dl.rec': '推荐 · 当前设备',
      'dl.winSub': 'Windows 10 / 11 (64-bit x64) · 液态玻璃安装向导',
      'dl.winBtn': '下载 Windows 安装包',
      'dl.macArmSub': 'M1 / M2 / M3 / M4 芯片原生 arm64 · 含安装向导',
      'dl.macArmBtn': '下载 Apple Silicon 版',
      'dl.macIntelSub': 'Intel 芯片 Mac (x86_64) · macOS 12+',
      'dl.macIntelBtn': '下载 Intel Mac 版',
      'dl.macTipTitle': 'macOS 首次打开提示（开源自签名应用）',
      'dl.macTipDesc':
        '将 Lucent Browser.app 拖入「应用程序」后，如系统提示“已损坏”或“无法验证开发者”，在终端执行以下一行命令移除隔离属性即可正常启动：',
      'dl.releaseNotesTitle': '最新更新动态',
      'dl.viewAllReleases': '前往 GitHub Releases 查看全部历史版本与校验哈希 →'
    },
    en: {
      'nav.preview': 'Preview',
      'nav.features': 'Architecture',
      'nav.suite': '16 Power Tools',
      'nav.mcp': 'MCP & Agents',
      'nav.download': 'Download',
      'nav.get': 'Download Free',
      'hero.badge': 'v1.2 Power Suite & 2-Tier Bilingual Cache · Built-in Auto-Updates',
      'hero.title1': 'Meet Your Next-Gen',
      'hero.title2': 'Local-First AI Liquid Browser',
      'hero.subtitle':
        'Crafted with Liquid Glass aesthetics, Tri-Brain AI workflows, Ego-style MCP background spaces, and 16 built-in power tools. Zero telemetry, tab hibernation, and AES-256 sync between Windows and macOS.',
      'hero.dlDefault': 'Download Lucent Browser',
      'hero.allPlatforms': 'All Platforms',
      'hero.pill1': 'Windows & macOS (Apple Silicon / Intel)',
      'hero.pill2': 'Open Source & Zero Telemetry',
      'hero.pill3': 'Zero-Config Cached Bilingual Translate',
      'hero.pill4': 'Direct In-App GitHub Auto-Update',
      'stage.tab1': 'Bilingual & AI Copilot',
      'stage.tab2': 'Ego AI Takeover',
      'stage.tab3': 'Multi-Tile & Drop Shelf',
      'stage.tab4': 'Raycast Palette (Try Live)',
      'features.eyebrow': 'CORE ARCHITECTURE',
      'features.title': 'More Than Fast — A Complete AI Desktop Workstation',
      'features.desc': 'Engineered from the ground up for power users, privacy, and seamless AI collaboration.',
      'bento.1.title': 'Tri-Brain AI + Zero-Config Bilingual Translation',
      'bento.1.desc':
        'Bring DeepSeek, OpenAI, or local Ollama embeddings. Deep Research, structured Excel/CSV extraction, video digest, inline Ghost Writer (Alt+/), and dual-engine bilingual translation with instant 2-tier local caching.',
      'bento.2.title': 'Per-Space Proxy, Account Containers & Privacy Shield',
      'bento.2.desc':
        'Assign independent proxy rules per Space, run multiple accounts on the same site via isolated containers, block WebRTC IP leaks, add Canvas noise, and auto-dismiss cookie banners.',
      'bento.3.title': 'Windows ↔ MacBook E2E Encrypted Cloud Sync',
      'bento.3.desc':
        'No third-party servers. Bookmarks, Spaces, vault credentials, and settings are encrypted locally with AES-256-GCM + PBKDF2-SHA256 and synced via your private GitHub repo, WebDAV, or local folder.',
      'bento.4.title': 'Built for 100+ Tabs Without Lag',
      'bento.4.desc':
        'Automatic background hibernation, visual Tab Deck search, collapsible vertical tab rail, customizable single-row Liquid Glass bar, and native Apple Silicon acceleration.',
      'suite.eyebrow': 'POWER SUITE v1.2',
      'suite.title': '16 Power Tools Inside One Clean Hub',
      'suite.desc': 'Replace dozens of heavy extensions. Press Alt+Shift+P or click the top bar hub anytime.',
      'mcp.title': 'Let AI Agents Operate Real Logged-In Web Apps Safely',
      'mcp.desc':
        'Built-in MCP Server (Stdio & HTTP) connects Antigravity, Claude, and Codex to isolated background AI Task Spaces that inherit your real sessions without stealing focus — complete with animated AI cursor and 1-click Takeover HUD.',
      'dl.title': 'Download Lucent Browser',
      'dl.desc': 'Always synced with the latest GitHub Release. Future updates install directly inside Settings → Software Update.',
      'dl.rec': 'Recommended for You',
      'dl.winSub': 'Windows 10 / 11 (64-bit x64) · Liquid Glass Installer',
      'dl.winBtn': 'Download for Windows',
      'dl.macArmSub': 'Native Apple Silicon (M1–M4 arm64) · Includes Wizard',
      'dl.macArmBtn': 'Download for Apple Silicon',
      'dl.macIntelSub': 'Intel Mac (x86_64) · macOS 12+',
      'dl.macIntelBtn': 'Download for Intel Mac',
      'dl.macTipTitle': 'macOS First Launch Tip (Ad-Hoc Signed Open Source)',
      'dl.macTipDesc':
        'After dragging Lucent Browser.app to Applications, if macOS warns about an unverified developer, run this one-liner in Terminal once:',
      'dl.releaseNotesTitle': 'Latest Release Highlights',
      'dl.viewAllReleases': 'Browse all releases & SHA-256 checksums on GitHub →'
    }
  }

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return ''
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  let toastTimer = null
  function showToast(msg) {
    const el = document.getElementById('toast')
    if (!el) return
    el.textContent = msg
    el.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text)
      showToast(successMsg)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      showToast(successMsg)
    }
  }

  // ==================== Visitor Platform & Architecture Detection ====================
  async function detectVisitorPlatform() {
    const ua = navigator.userAgent || ''
    const isMac = /Macintosh|Mac OS X/i.test(ua)
    const isWin = /Windows/i.test(ua)

    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
      try {
        const hints = await navigator.userAgentData.getHighEntropyValues(['platform', 'architecture'])
        const plat = String(hints.platform || '').toLowerCase()
        const arch = String(hints.architecture || '').toLowerCase()
        if (plat.includes('win')) return 'win'
        if (plat.includes('mac')) {
          return arch.includes('arm') ? 'mac-arm64' : 'mac-x64'
        }
      } catch {
        // Fall through
      }
    }

    if (isWin) return 'win'
    if (isMac) {
      // Probe WebGL renderer to distinguish Apple Silicon from Intel Macs on Safari/Chrome
      try {
        const c = document.createElement('canvas')
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl')
        if (gl) {
          const ext = gl.getExtension('WEBGL_debug_renderer_info')
          const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : ''
          if (/Apple/i.test(renderer) && !/Intel/i.test(renderer)) return 'mac-arm64'
          if (/Intel/i.test(renderer)) return 'mac-x64'
        }
      } catch {
        // Default modern Macs to Apple Silicon
      }
      return 'mac-arm64'
    }
    return 'win'
  }

  function applyPlatformHighlight() {
    const plat = state.platform
    document.querySelectorAll('.dl-card').forEach((card) => {
      card.classList.toggle('recommended', card.getAttribute('data-platform') === plat)
    })

    const heroLink = document.getElementById('hero-primary-download')
    const heroLabel = document.getElementById('hero-primary-label')
    const heroMeta = document.getElementById('hero-primary-meta')
    const heroIcon = document.getElementById('hero-os-icon')
    if (!heroLink || !heroLabel || !heroMeta) return

    const asset = state.assets[plat] || state.assets.win
    heroLink.setAttribute('href', asset.url)

    const labels = {
      zh: {
        win: '下载 Windows 安装包',
        'mac-arm64': '下载 macOS Apple Silicon 版',
        'mac-x64': '下载 macOS Intel 版'
      },
      en: {
        win: 'Download for Windows',
        'mac-arm64': 'Download for Apple Silicon',
        'mac-x64': 'Download for Intel Mac'
      }
    }
    heroLabel.textContent = labels[state.lang][plat]
    const sizeText = formatSize(asset.size)
    heroMeta.textContent = sizeText ? `${state.releaseTag} · ${sizeText}` : state.releaseTag

    if (heroIcon) {
      heroIcon.innerHTML =
        plat === 'win'
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5 10.6 4.4v7.1H3V5.5Zm8.6-1.3L21 2.8v8.7h-9.4V4.2ZM3 12.5h7.6v7.1L3 18.5v-6Zm8.6 0H21v8.7l-9.4-1.4v-7.3Z"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.36 12.7c-.02-2.16 1.76-3.2 1.84-3.25-1-1.47-2.57-1.67-3.12-1.7-1.32-.13-2.6.78-3.27.78-.68 0-1.71-.76-2.82-.74-1.45.02-2.8.85-3.54 2.15-1.52 2.63-.39 6.53 1.08 8.66.72 1.04 1.58 2.21 2.71 2.17 1.09-.04 1.5-.7 2.82-.7 1.31 0 1.69.7 2.83.68 1.17-.02 1.91-1.06 2.62-2.11.83-1.21 1.17-2.38 1.19-2.44-.03-.01-2.29-.88-2.34-3.5ZM14.2 6.32c.6-.73 1-1.74.89-2.75-.86.04-1.91.57-2.53 1.3-.55.64-1.04 1.67-.91 2.66.96.08 1.95-.49 2.55-1.21Z"/></svg>'
    }
  }

  // ==================== Live GitHub Releases Hydration ====================
  async function hydrateLatestRelease() {
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' }
      })
      if (!res.ok) return
      const data = await res.json()
      const tag = data.tag_name || FALLBACK_VERSION
      state.releaseTag = tag

      document.querySelectorAll('[data-release-tag]').forEach((el) => {
        el.textContent = tag
      })

      const assets = Array.isArray(data.assets) ? data.assets : []
      const winAsset = assets.find((a) => /\.exe$/i.test(a.name))
      const macArmAsset = assets.find((a) => /arm64\.dmg$/i.test(a.name))
      const macX64Asset = assets.find((a) => /x64\.dmg$/i.test(a.name))

      if (winAsset) {
        state.assets.win = { url: winAsset.browser_download_url, size: winAsset.size }
      }
      if (macArmAsset) {
        state.assets['mac-arm64'] = { url: macArmAsset.browser_download_url, size: macArmAsset.size }
      }
      if (macX64Asset) {
        state.assets['mac-x64'] = { url: macX64Asset.browser_download_url, size: macX64Asset.size }
      }

      for (const key of ['win', 'mac-arm64', 'mac-x64']) {
        const link = document.querySelector(`[data-asset-link="${key}"]`)
        const ver = document.querySelector(`[data-asset-ver="${key}"]`)
        const sizeEl = document.querySelector(`[data-asset-size="${key}"]`)
        if (link && state.assets[key]?.url) link.setAttribute('href', state.assets[key].url)
        if (ver) ver.textContent = tag
        if (sizeEl && state.assets[key]?.size) sizeEl.textContent = formatSize(state.assets[key].size)
      }

      const dateBadge = document.getElementById('release-date-badge')
      if (dateBadge && data.published_at) {
        dateBadge.textContent = `${tag} · ${String(data.published_at).slice(0, 10)}`
      }

      const notesList = document.getElementById('release-notes-list')
      if (notesList && typeof data.body === 'string' && data.body.trim()) {
        const lines = data.body
          .split(/\r?\n/)
          .map((l) => l.replace(/^[-*•#>\s]+/, '').trim())
          .filter((l) => l.length > 6 && !/^full changelog/i.test(l) && !/^what's changed/i.test(l))
          .slice(0, 4)
        if (lines.length > 0) {
          notesList.innerHTML = ''
          for (const line of lines) {
            const li = document.createElement('li')
            li.textContent = line.replace(/\*\*/g, '').replace(/https?:\/\/\S+/g, '').trim()
            if (li.textContent) notesList.appendChild(li)
          }
        }
      }

      applyPlatformHighlight()
    } catch {
      // Keep rock-solid fallback direct links
    }
  }

  // ==================== 16 Power Suite Renderer & Filter ====================
  let activeFilter = 'all'
  function renderPowerSuite() {
    const grid = document.getElementById('suite-grid')
    if (!grid) return
    grid.innerHTML = ''
    for (const item of POWER_SUITE) {
      const [title, desc] = item[state.lang]
      const el = document.createElement('article')
      el.className = `suite-item${activeFilter !== 'all' && item.cat !== activeFilter ? ' hidden' : ''}`
      el.dataset.cat = item.cat
      el.innerHTML = `
        <div class="suite-top">
          <span class="suite-emoji">${item.emoji}</span>
          <span class="kbd">${item.kbd}</span>
        </div>
        <h4></h4>
        <p></p>
      `
      el.querySelector('h4').textContent = title
      el.querySelector('p').textContent = desc
      grid.appendChild(el)
    }
  }

  function setupPowerSuiteFilters() {
    document.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.getAttribute('data-filter') || 'all'
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'))
        btn.classList.add('active')
        document.querySelectorAll('.suite-item').forEach((card) => {
          const cat = card.getAttribute('data-cat')
          card.classList.toggle('hidden', activeFilter !== 'all' && cat !== activeFilter)
        })
      })
    })
  }

  // ==================== Interactive Browser Preview Stage ====================
  function setupPreviewStage() {
    const urls = {
      bilingual: 'docs.lucent.ai/architecture/local-first',
      ego: 'github.com/wenhpoe/lucent-browser/releases',
      workspace: 'lucent://workspace/4-grid-dev-lab',
      raycast: 'lucent://command-palette'
    }
    const urlText = document.getElementById('mock-url-text')
    document.querySelectorAll('.stage-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const scene = tab.getAttribute('data-scene') || 'bilingual'
        document.querySelectorAll('.stage-tab').forEach((t) => t.classList.remove('active'))
        tab.classList.add('active')
        document.querySelectorAll('.scene').forEach((panel) => {
          panel.classList.toggle('active', panel.getAttribute('data-scene-panel') === scene)
        })
        if (urlText && urls[scene]) urlText.textContent = urls[scene]
        if (scene === 'raycast') {
          const inp = document.getElementById('live-cmd-input')
          if (inp) inp.focus({ preventScroll: true })
        }
      })
    })
  }

  // ==================== Safe Interactive Raycast Evaluator (No eval) ====================
  function safeMathEval(expr) {
    const clean = expr.replace(/\s+/g, '')
    if (!clean || !/^[0-9+\-*/().%^]+$/.test(clean) || !/[+\-*/%^]/.test(clean)) return null
    let i = 0
    function parseExpr() {
      let left = parseTerm()
      while (i < clean.length && (clean[i] === '+' || clean[i] === '-')) {
        const op = clean[i++]
        const right = parseTerm()
        left = op === '+' ? left + right : left - right
      }
      return left
    }
    function parseTerm() {
      let left = parsePower()
      while (i < clean.length && (clean[i] === '*' || clean[i] === '/' || clean[i] === '%')) {
        const op = clean[i++]
        const right = parsePower()
        if (op === '*') left *= right
        else if (op === '/') left = right === 0 ? NaN : left / right
        else left %= right
      }
      return left
    }
    function parsePower() {
      let base = parseUnary()
      if (i < clean.length && clean[i] === '^') {
        i++
        base = Math.pow(base, parsePower())
      }
      return base
    }
    function parseUnary() {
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
        const val = parseExpr()
        if (clean[i] !== ')') return NaN
        i++
        return val
      }
      const start = i
      while (i < clean.length && /[0-9.]/.test(clean[i])) i++
      if (start === i) return NaN
      return Number(clean.slice(start, i))
    }
    const result = parseExpr()
    if (i !== clean.length || !Number.isFinite(result)) return null
    return Number(result.toFixed(6)).toString()
  }

  function setupLiveCommandDemo() {
    const input = document.getElementById('live-cmd-input')
    const kindEl = document.getElementById('live-cmd-kind')
    const valEl = document.getElementById('live-cmd-value')
    const copyBtn = document.getElementById('live-cmd-copy')
    if (!input || !kindEl || !valEl) return

    const rates = { usd: 7.24, eur: 7.82, jpy: 0.048, gbp: 9.18, hkd: 0.93 }

    function evaluate(raw) {
      const q = raw.trim()
      if (!q) {
        kindEl.textContent = 'Lucent 超级命令面板'
        valEl.textContent = '输入算式、汇率、uuid 或 b64 ...'
        return
      }
      if (/^uuid$/i.test(q)) {
        kindEl.textContent = 'UUID v4 随机生成'
        valEl.textContent =
          crypto.randomUUID ? crypto.randomUUID() : '7c9e6679-7425-40de-944b-e07fc1f90ae7'
        return
      }
      const b64 = q.match(/^b64\s+(.+)$/i)
      if (b64) {
        kindEl.textContent = 'Base64 实时编码'
        try {
          valEl.textContent = btoa(unescape(encodeURIComponent(b64[1])))
        } catch {
          valEl.textContent = '编码失败'
        }
        return
      }
      const fx = q.match(/^(\d+(?:\.\d+)?)\s*(usd|eur|jpy|gbp|hkd)$/i)
      if (fx) {
        const amt = Number(fx[1])
        const cur = fx[2].toLowerCase()
        kindEl.textContent = `参考汇率换算 (${cur.toUpperCase()} → CNY)`
        valEl.textContent = `¥ ${(amt * rates[cur]).toFixed(2)}`
        return
      }
      const math = safeMathEval(q)
      if (math !== null) {
        kindEl.textContent = '即时数学计算器'
        valEl.textContent = math
        return
      }
      kindEl.textContent = '快捷指令匹配'
      valEl.textContent = `在 Lucent 中直达「${q}」`
    }

    input.addEventListener('input', () => evaluate(input.value))
    document.querySelectorAll('[data-demo-expr]').forEach((row) => {
      row.addEventListener('click', () => {
        const expr = row.getAttribute('data-demo-expr') || ''
        input.value = expr
        evaluate(expr)
      })
    })
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        void copyText(valEl.textContent || '', state.lang === 'zh' ? '已复制计算结果' : 'Copied result')
      })
    }
    evaluate(input.value)
  }

  // ==================== Language Toggle ====================
  function applyLanguage(lang) {
    state.lang = lang
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    const btn = document.getElementById('lang-toggle')
    if (btn) btn.textContent = lang === 'zh' ? 'EN' : '中文'

    const dict = I18N[lang]
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n')
      if (key && dict[key]) el.textContent = dict[key]
    })

    const filterLabels =
      lang === 'zh'
        ? { all: '全部 16 项', capture: '捕获与工作台', privacy: '隐私与多账号', reading: '阅读与专注', dev: '开发与跨端同步' }
        : { all: 'All 16 Tools', capture: 'Capture & Workspace', privacy: 'Privacy & Accounts', reading: 'Reading & Focus', dev: 'Dev & Sync' }
    document.querySelectorAll('.filter-pill').forEach((pill) => {
      const f = pill.getAttribute('data-filter')
      if (f && filterLabels[f]) pill.textContent = filterLabels[f]
    })

    renderPowerSuite()
    applyPlatformHighlight()
  }

  // ==================== Spotlight Cards & Scroll Reveal ====================
  function setupVisualPolish() {
    document.querySelectorAll('.glass-card').forEach((card) => {
      card.addEventListener('mousemove', (e) => {
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`)
        card.style.setProperty('--my', `${e.clientY - rect.top}px`)
      })
    })

    const reveals = document.querySelectorAll('.reveal')
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('visible')
              io.unobserve(entry.target)
            }
          }
        },
        { threshold: 0.1 }
      )
      reveals.forEach((el) => io.observe(el))
    } else {
      reveals.forEach((el) => el.classList.add('visible'))
    }
  }

  // ==================== Lightweight Liquid Refraction Canvas ====================
  function setupAuroraCanvas() {
    const canvas = document.getElementById('aurora-canvas')
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0
    let rafId = 0

    const orbs = [
      { x: 0.22, y: 0.25, r: 340, dx: 0.00018, dy: 0.00013, color: 'rgba(56, 189, 248, 0.16)' },
      { x: 0.78, y: 0.22, r: 360, dx: -0.00015, dy: 0.00016, color: 'rgba(129, 140, 248, 0.16)' },
      { x: 0.55, y: 0.72, r: 320, dx: 0.00012, dy: -0.00014, color: 'rgba(244, 114, 182, 0.12)' }
    ]

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    function frame(t) {
      ctx.clearRect(0, 0, width, height)
      for (let idx = 0; idx < orbs.length; idx++) {
        const o = orbs[idx]
        const px = (o.x + Math.sin(t * o.dx + idx * 2.1) * 0.09) * width
        const py = (o.y + Math.cos(t * o.dy + idx * 1.7) * 0.08) * height
        const g = ctx.createRadialGradient(px, py, 0, px, py, o.r)
        g.addColorStop(0, o.color)
        g.addColorStop(1, 'rgba(5, 7, 14, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(px, py, o.r, 0, Math.PI * 2)
        ctx.fill()
      }
      rafId = requestAnimationFrame(frame)
    }

    resize()
    window.addEventListener('resize', resize, { passive: true })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(rafId)
      else rafId = requestAnimationFrame(frame)
    })
    rafId = requestAnimationFrame(frame)
  }

  // ==================== Bootstrap ====================
  async function init() {
    renderPowerSuite()
    setupPowerSuiteFilters()
    setupPreviewStage()
    setupLiveCommandDemo()
    setupVisualPolish()
    setupAuroraCanvas()

    const langBtn = document.getElementById('lang-toggle')
    if (langBtn) {
      langBtn.addEventListener('click', () => {
        applyLanguage(state.lang === 'zh' ? 'en' : 'zh')
      })
    }

    const copyMcp = document.getElementById('copy-mcp-btn')
    if (copyMcp) {
      copyMcp.addEventListener('click', () => {
        const code = JSON.stringify(
          {
            mcpServers: {
              'lucent-browser': {
                command: 'node',
                args: ['/path/to/Lucent/resources/mcp/lucent-mcp-stdio.mjs']
              }
            }
          },
          null,
          2
        )
        void copyText(code, state.lang === 'zh' ? '已复制 MCP 配置模板' : 'Copied MCP config')
      })
    }

    const copyXattr = document.getElementById('copy-xattr-btn')
    if (copyXattr) {
      copyXattr.addEventListener('click', () => {
        void copyText(
          'xattr -cr "/Applications/Lucent Browser.app"',
          state.lang === 'zh' ? '已复制终端命令' : 'Copied Terminal command'
        )
      })
    }

    state.platform = await detectVisitorPlatform()
    applyPlatformHighlight()
    void hydrateLatestRelease()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void init())
  } else {
    void init()
  }
})()
