(() => {
  const REPO = 'wenhpoe/lucent-browser'
  const FALLBACK_VERSION = 'v1.2.0'

  // ==================== Exact Real Lucent Browser Themes (from src/renderer/styles/themes.ts) ====================
  const SPACE_THEMES = {
    graphite: {
      mode: 'dark',
      name: '液态曜石',
      silk: {
        deep: [0.025, 0.028, 0.045],
        mid: [0.08, 0.10, 0.19],
        glow: [0.22, 0.28, 0.48],
        crest: [0.82, 0.72, 0.60]
      },
      vars: {
        '--bg-canvas': '#090b10',
        '--bg-surface': 'rgba(24, 26, 34, 0.62)',
        '--bg-surface-solid': 'rgba(22, 24, 31, 0.88)',
        '--bg-glass': 'rgba(28, 30, 40, 0.50)',
        '--bg-glass-strong': 'rgba(22, 24, 32, 0.84)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.09)',
        '--bg-subtle': 'rgba(255, 255, 255, 0.075)',
        '--bg-hover': 'rgba(255, 255, 255, 0.12)',
        '--bg-active': 'rgba(255, 255, 255, 0.16)',
        '--border': 'rgba(255, 255, 255, 0.16)',
        '--border-strong': 'rgba(255, 255, 255, 0.28)',
        '--border-hairline': 'rgba(255, 255, 255, 0.10)',
        '--glass-divider': 'rgba(255, 255, 255, 0.16)',
        '--specular': 'rgba(255, 255, 255, 0.28)',
        '--specular-soft': 'rgba(255, 255, 255, 0.10)',
        '--hero-text': '#f8fafc',
        '--hero-text-sub': 'rgba(241, 245, 249, 0.80)',
        '--text-primary': '#f8fafc',
        '--text-secondary': '#cbd5e1',
        '--text-muted': '#94a3b8',
        '--accent': '#f8fafc',
        '--accent-fg': '#090b10',
        '--tint': '#e2cfa8',
        '--tint-soft': 'rgba(226, 207, 168, 0.16)',
        '--tint-border': 'rgba(226, 207, 168, 0.38)',
        '--irid-1': '#e2cfa8',
        '--irid-2': '#c4d4f2',
        '--irid-3': '#b4a7e8',
        '--irid-4': '#8fc9d8',
        '--shadow-glass': '0 16px 44px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.30)',
        '--shadow-tab': '0 2px 10px rgba(0, 0, 0, 0.40)',
        '--shadow-float': '0 28px 72px rgba(0, 0, 0, 0.68), 0 4px 18px rgba(0, 0, 0, 0.40)',
        '--code-bg': 'rgba(8, 10, 16, 0.56)',
        '--code-text': '#e2e8f0'
      }
    },
    alabaster: {
      mode: 'light',
      name: '极境湖光',
      silk: {
        deep: [0.06, 0.14, 0.34],
        mid: [0.14, 0.39, 0.72],
        glow: [0.36, 0.73, 0.89],
        crest: [0.99, 0.90, 0.78]
      },
      vars: {
        '--bg-canvas': '#1c3b73',
        '--bg-surface': 'rgba(255, 255, 255, 0.68)',
        '--bg-surface-solid': 'rgba(255, 255, 255, 0.88)',
        '--bg-glass': 'rgba(255, 255, 255, 0.58)',
        '--bg-glass-strong': 'rgba(255, 255, 255, 0.84)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
        '--bg-subtle': 'rgba(15, 23, 42, 0.055)',
        '--bg-hover': 'rgba(15, 23, 42, 0.085)',
        '--bg-active': 'rgba(255, 255, 255, 0.88)',
        '--border': 'rgba(255, 255, 255, 0.48)',
        '--border-strong': 'rgba(255, 255, 255, 0.74)',
        '--border-hairline': 'rgba(15, 23, 42, 0.09)',
        '--glass-divider': 'rgba(15, 23, 42, 0.14)',
        '--specular': 'rgba(255, 255, 255, 0.92)',
        '--specular-soft': 'rgba(255, 255, 255, 0.45)',
        '--hero-text': '#ffffff',
        '--hero-text-sub': 'rgba(255, 255, 255, 0.88)',
        '--text-primary': '#0f172a',
        '--text-secondary': '#475569',
        '--text-muted': '#64748b',
        '--accent': '#0f172a',
        '--accent-fg': '#ffffff',
        '--tint': '#1d4ed8',
        '--tint-soft': 'rgba(29, 78, 216, 0.12)',
        '--tint-border': 'rgba(29, 78, 216, 0.30)',
        '--irid-1': '#60a5fa',
        '--irid-2': '#a78bfa',
        '--irid-3': '#f5b097',
        '--irid-4': '#5eead4',
        '--shadow-glass': '0 12px 36px rgba(10, 26, 58, 0.18), 0 2px 8px rgba(10, 26, 58, 0.08)',
        '--shadow-tab': '0 2px 8px rgba(10, 26, 58, 0.12)',
        '--shadow-float': '0 24px 64px rgba(10, 26, 58, 0.28), 0 4px 16px rgba(10, 26, 58, 0.12)',
        '--code-bg': 'rgba(15, 23, 42, 0.06)',
        '--code-text': '#1e293b'
      }
    },
    mist: {
      mode: 'light',
      name: '霞光冰川',
      silk: {
        deep: [0.13, 0.11, 0.28],
        mid: [0.42, 0.27, 0.56],
        glow: [0.88, 0.52, 0.62],
        crest: [0.99, 0.85, 0.72]
      },
      vars: {
        '--bg-canvas': '#372e63',
        '--bg-surface': 'rgba(255, 252, 253, 0.70)',
        '--bg-surface-solid': 'rgba(255, 252, 253, 0.90)',
        '--bg-glass': 'rgba(255, 252, 253, 0.58)',
        '--bg-glass-strong': 'rgba(255, 252, 253, 0.86)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
        '--bg-subtle': 'rgba(42, 28, 64, 0.06)',
        '--bg-hover': 'rgba(42, 28, 64, 0.09)',
        '--bg-active': 'rgba(255, 255, 255, 0.90)',
        '--border': 'rgba(255, 255, 255, 0.50)',
        '--border-strong': 'rgba(255, 255, 255, 0.74)',
        '--border-hairline': 'rgba(42, 28, 64, 0.10)',
        '--glass-divider': 'rgba(42, 28, 64, 0.14)',
        '--specular': 'rgba(255, 255, 255, 0.94)',
        '--specular-soft': 'rgba(255, 255, 255, 0.48)',
        '--hero-text': '#ffffff',
        '--hero-text-sub': 'rgba(255, 255, 255, 0.90)',
        '--text-primary': '#211936',
        '--text-secondary': '#574c70',
        '--text-muted': '#7a6f92',
        '--accent': '#2c214a',
        '--accent-fg': '#ffffff',
        '--tint': '#6d44a6',
        '--tint-soft': 'rgba(109, 68, 166, 0.12)',
        '--tint-border': 'rgba(109, 68, 166, 0.30)',
        '--irid-1': '#c084fc',
        '--irid-2': '#f472b6',
        '--irid-3': '#fbbf24',
        '--irid-4': '#818cf8',
        '--shadow-glass': '0 12px 36px rgba(32, 18, 56, 0.22), 0 2px 8px rgba(32, 18, 56, 0.10)',
        '--shadow-tab': '0 2px 8px rgba(32, 18, 56, 0.14)',
        '--shadow-float': '0 24px 64px rgba(32, 18, 56, 0.30), 0 4px 16px rgba(32, 18, 56, 0.14)',
        '--code-bg': 'rgba(44, 33, 74, 0.06)',
        '--code-text': '#2c214a'
      }
    },
    sage: {
      mode: 'light',
      name: '松烟流玉',
      silk: {
        deep: [0.04, 0.13, 0.12],
        mid: [0.10, 0.33, 0.28],
        glow: [0.34, 0.65, 0.54],
        crest: [0.96, 0.88, 0.70]
      },
      vars: {
        '--bg-canvas': '#15302a',
        '--bg-surface': 'rgba(252, 253, 250, 0.70)',
        '--bg-surface-solid': 'rgba(252, 253, 250, 0.90)',
        '--bg-glass': 'rgba(252, 253, 250, 0.58)',
        '--bg-glass-strong': 'rgba(252, 253, 250, 0.86)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.58)',
        '--bg-subtle': 'rgba(18, 44, 34, 0.06)',
        '--bg-hover': 'rgba(18, 44, 34, 0.09)',
        '--bg-active': 'rgba(255, 255, 253, 0.90)',
        '--border': 'rgba(255, 255, 255, 0.50)',
        '--border-strong': 'rgba(255, 255, 255, 0.74)',
        '--border-hairline': 'rgba(18, 44, 34, 0.10)',
        '--glass-divider': 'rgba(18, 44, 34, 0.14)',
        '--specular': 'rgba(255, 255, 252, 0.94)',
        '--specular-soft': 'rgba(255, 255, 252, 0.46)',
        '--hero-text': '#ffffff',
        '--hero-text-sub': 'rgba(255, 255, 255, 0.90)',
        '--text-primary': '#13281f',
        '--text-secondary': '#415c50',
        '--text-muted': '#678075',
        '--accent': '#1c4233',
        '--accent-fg': '#ffffff',
        '--tint': '#1d6b52',
        '--tint-soft': 'rgba(29, 107, 82, 0.12)',
        '--tint-border': 'rgba(29, 107, 82, 0.30)',
        '--irid-1': '#34d399',
        '--irid-2': '#67e8f9',
        '--irid-3': '#fcd34d',
        '--irid-4': '#6ee7b7',
        '--shadow-glass': '0 12px 36px rgba(10, 32, 24, 0.22), 0 2px 8px rgba(10, 32, 24, 0.10)',
        '--shadow-tab': '0 2px 8px rgba(10, 32, 24, 0.14)',
        '--shadow-float': '0 24px 64px rgba(10, 32, 24, 0.30), 0 4px 16px rgba(10, 32, 24, 0.14)',
        '--code-bg': 'rgba(18, 44, 34, 0.06)',
        '--code-text': '#18362a'
      }
    }
  }

  // ==================== Exact 3D Normal-Lit Folded-Silk Generator (from WebGLFluidBackdrop.tsx) ====================
  const cachedSilkUrls = new Map()

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0))
    return t * t * (3 - 2 * t)
  }

  function waveField(px, py, t) {
    let qx = px + 0.38 * Math.sin(py * 1.45 + t * 0.55)
    let qy = py + 0.32 * Math.cos(px * 1.2 - t * 0.42)
    qx += 0.22 * Math.sin((qx + qy) * 1.85 - t * 0.35)
    qy += 0.18 * Math.cos((qx - qy) * 1.6 + t * 0.48)

    const foldA = Math.sin(qx * 1.55 + qy * 1.15 + t * 0.32)
    const foldB = Math.cos(qx * 0.95 - qy * 1.75 - t * 0.26)
    const dx = qx - 0.25
    const dy = qy + 0.15
    const foldC = Math.sin(Math.sqrt(dx * dx + dy * dy) * 2.15 - t * 0.4)
    return foldA * 0.48 + foldB * 0.34 + foldC * 0.28
  }

  function bakeSilkTexture(themeId) {
    const existing = cachedSilkUrls.get(themeId)
    if (existing) return existing
    const pal = (SPACE_THEMES[themeId] || SPACE_THEMES.graphite).silk
    const w = 260
    const h = 148
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''

    const img = ctx.createImageData(w, h)
    const data = img.data
    const aspect = w / h
    const t = 2.15

    const klLen = Math.hypot(0.42, 0.58, 0.7)
    const kx = 0.42 / klLen
    const ky = 0.58 / klLen
    const kz = 0.7 / klLen

    const rlLen = Math.hypot(-0.65, -0.25, 0.65)
    const rx = -0.65 / rlLen
    const ry = -0.25 / rlLen
    const rz = 0.65 / rlLen

    const eps = 0.025
    let ptr = 0

    for (let y = 0; y < h; y++) {
      const v = 1 - y / (h - 1)
      const py = v - 0.5
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1)
        const px = (u - 0.5) * aspect

        const h0 = waveField(px * 1.15, py * 1.15, t)
        const hx = waveField((px + eps) * 1.15, py * 1.15, t) - h0
        const hy = waveField(px * 1.15, (py + eps) * 1.15, t) - h0

        const nx0 = -hx * 11.0
        const ny0 = -hy * 11.0
        const nLen = Math.hypot(nx0, ny0, 1.0)
        const nx = nx0 / nLen
        const ny = ny0 / nLen
        const nz = 1.0 / nLen

        const ndotl = nx * kx + ny * ky + nz * kz
        const diff = clamp01(ndotl * 0.5 + 0.5)
        const rim = Math.pow(clamp01(nx * rx + ny * ry + nz * rz), 2.4)
        const spec = Math.pow(clamp01(2 * ndotl * nz - kz), 5.0)

        const band1 = smoothstep(-0.78, 0.58, h0 + v * 0.35 - u * 0.18)
        const band2 = smoothstep(-0.22, 0.72, h0 * 0.85 + diff * 0.55 - 0.25)
        const horizon = smoothstep(0.15, 0.98, (1.0 - Math.abs(v - 0.36) * 1.75) * diff + rim * 0.55)
        const hPow = Math.pow(horizon, 2.2) * 0.58
        const vig = 0.76 + (1.03 - 0.76) * smoothstep(1.42, 0.2, Math.hypot(px, py))

        let r = pal.deep[0] + (pal.mid[0] - pal.deep[0]) * band1
        let g = pal.deep[1] + (pal.mid[1] - pal.deep[1]) * band1
        let b = pal.deep[2] + (pal.mid[2] - pal.deep[2]) * band1

        const b2 = band2 * 0.78
        r += (pal.glow[0] - r) * b2
        g += (pal.glow[1] - g) * b2
        b += (pal.glow[2] - b) * b2

        r += (pal.crest[0] - r) * hPow + pal.crest[0] * spec * 0.32 + pal.glow[0] * rim * 0.18
        g += (pal.crest[1] - g) * hPow + pal.crest[1] * spec * 0.32 + pal.glow[1] * rim * 0.18
        b += (pal.crest[2] - b) * hPow + pal.crest[2] * spec * 0.32 + pal.glow[2] * rim * 0.18

        data[ptr++] = Math.round(clamp01(r * vig) * 255)
        data[ptr++] = Math.round(clamp01(g * vig) * 255)
        data[ptr++] = Math.round(clamp01(b * vig) * 255)
        data[ptr++] = 255
      }
    }

    ctx.putImageData(img, 0, 0)
    const url = canvas.toDataURL('image/png')
    cachedSilkUrls.set(themeId, url)
    return url
  }

  const state = {
    theme: 'graphite',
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

  function applyTheme(themeId, announce = false) {
    const theme = SPACE_THEMES[themeId] || SPACE_THEMES.graphite
    state.theme = themeId
    const root = document.documentElement
    root.classList.add('theme-switching')
    root.setAttribute('data-theme-mode', theme.mode)
    for (const [k, v] of Object.entries(theme.vars)) {
      root.style.setProperty(k, v)
    }

    const silkUrl = bakeSilkTexture(themeId)
    const silkLayer = document.getElementById('silk-layer')
    const mockSilk = document.getElementById('mock-window-silk')
    if (silkLayer && silkUrl) silkLayer.style.backgroundImage = `url("${silkUrl}")`
    if (mockSilk && silkUrl) mockSilk.style.backgroundImage = `url("${silkUrl}")`

    document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-theme-pick') === themeId)
    })

    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) metaTheme.setAttribute('content', theme.vars['--bg-canvas'])

    void root.offsetWidth
    requestAnimationFrame(() => root.classList.remove('theme-switching'))

    if (announce) {
      showToast(state.lang === 'zh' ? `已切换至「${theme.name}」光影场景` : `Switched theme: ${theme.name}`)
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
      'nav.preview': '实景体验',
      'nav.features': '核心架构',
      'nav.suite': '16 项百宝箱',
      'nav.mcp': 'MCP 接管',
      'nav.download': '下载中心',
      'nav.get': '立即下载',
      'hero.badge': 'Optical Glass 2.0 · 16 项超级百宝箱与两级双语缓存现已发布',
      'hero.title1': '纯净如光，生而无界',
      'hero.title2': '本地优先 AI 液态浏览器',
      'hero.subtitle':
        '以 Tahoe / visionOS 级光学液态玻璃重构桌面浏览体验：内置三脑 AI 深度引擎、零配置缓存双语对照、Ego 级 MCP 后台空间接管与 16 项效率百宝箱，支持 Windows 与 macOS 原生自动更新。',
      'hero.dlDefault': '下载 Lucent Browser',
      'hero.allPlatforms': '全平台安装包',
      'hero.pill1': 'Windows & macOS (M1–M4 / Intel)',
      'hero.pill2': '100% 本地优先 · 开源零遥测',
      'hero.pill3': '4 套实时液态丝绸光影场景',
      'hero.pill4': '应用内一键直连 GitHub 自动更新',
      'stage.tab1': '液态新标签 & AI 浮窗',
      'stage.tab2': '双语对照 & 两级缓存',
      'stage.tab3': 'Ego 级 AI 接管',
      'stage.tab4': 'Raycast 命令面板（可试玩）',
      'features.eyebrow': 'CORE ARCHITECTURE',
      'features.title': '质感克制，内核强悍的随身 AI 工作站',
      'features.desc': '告别繁杂框线与臃肿插件，将光学玻璃交互、轻量化内存架构与深度 AI 能力浑然一体地融入每一次浏览。',
      'bento.1.title': 'Tri-Brain 三脑 AI 协同 + 零配置双语缓存翻译',
      'bento.1.desc':
        '自由接入 DeepSeek、OpenAI 与本地 Ollama 语义向量。支持深度全网调研、结构化数据提取（一键导出 Excel/CSV）、视频字幕摘要跳转、行内幽灵写作（Alt+/），以及自带「同页秒切 + 本地磁盘 LRU」两级缓存的双语对照翻译。',
      'bento.2.title': '分空间代理、同站多账号容器与隐私盾',
      'bento.2.desc':
        '每个工作空间独立选择直连或自定义代理；同站多账号容器以彩色底线与独立分区隔离，工作号与个人号同时在线不串号；主动防御 WebRTC IP 泄漏、Canvas 指纹追踪并自动拒绝对话框 Cookie 弹窗。',
      'bento.3.title': 'Windows ↔ MacBook 端到端加密云同步',
      'bento.3.desc':
        '零第三方服务器托管。书签、空间分组、密码库与偏好设置全部在本地使用 AES-256-GCM + PBKDF2-SHA256 加密，经由你自己的私有 GitHub 仓库、WebDAV 或本地网盘自由同步。',
      'bento.4.title': '百标签页零焦虑与高度可定制液态布局',
      'bento.4.desc':
        '后台标签自动休眠释放内存，配合分组卡片总览、流畅动效侧边树形标签栏与可自由定制组合的单行液态工具栏。支持原汁原味可拖拽 Chromium DevTools，并针对 macOS Apple Silicon 深度优化帧率与功耗。',
      'suite.eyebrow': 'POWER SUITE · 16 TOOLS',
      'suite.title': '16 项超级百宝箱，凝于顶栏一处入口',
      'suite.desc': '无需堆砌数十个拖慢启动速度的扩展程序，按 Alt+Shift+P 或点击顶栏百宝箱即可即开即用。',
      'mcp.title': '让你的 AI Agent 在后台空间里真实操作网页',
      'mcp.desc':
        '原生内置 MCP Server（Stdio 桥接与本地 HTTP），一键接入 Antigravity、Claude、Codex。Agent 在独立后台任务空间继承你的真实登录态执行调研与操作，绝不抢占焦点；随时切入可见虚拟光标与底部接管条，一键接管或交还。',
      'dl.title': '下载 Lucent Browser',
      'dl.desc': '页面实时直连 GitHub 最新正式版；安装后在「设置 → 软件更新」中即可一键自动升级到未来新版本。',
      'dl.rec': '推荐 · 当前设备',
      'dl.winSub': 'Windows 10 / 11 (64-bit x64) · 液态玻璃安装向导',
      'dl.winBtn': '下载 Windows 安装包',
      'dl.macArmSub': 'M1 / M2 / M3 / M4 原生 arm64 · 含液态安装向导',
      'dl.macArmBtn': '下载 Apple Silicon 版',
      'dl.macIntelSub': 'Intel 芯片 Mac (x86_64) · macOS 12+',
      'dl.macIntelBtn': '下载 Intel Mac 版',
      'dl.macTipTitle': 'macOS 首次启动提示（开源自签名应用）',
      'dl.macTipDesc':
        '将 Lucent Browser.app 拖入「应用程序」后，如系统提示“无法验证开发者”或“已损坏”，在终端执行以下一行命令解除隔离即可正常启动：',
      'dl.releaseNotesTitle': '最新更新动态',
      'dl.viewAllReleases': '前往 GitHub Releases 查看全部历史版本与校验哈希 →'
    },
    en: {
      'nav.preview': 'Preview',
      'nav.features': 'Architecture',
      'nav.suite': '16 Power Tools',
      'nav.mcp': 'MCP & Agents',
      'nav.download': 'Download',
      'nav.get': 'Download',
      'hero.badge': 'Optical Glass 2.0 · 16 Power Tools & 2-Tier Bilingual Cache',
      'hero.title1': 'Pure as Light.',
      'hero.title2': 'Local-First AI Liquid Browser',
      'hero.subtitle':
        'Crafted with Tahoe / visionOS Optical Liquid Glass: Tri-Brain AI workflows, zero-config cached bilingual translation, Ego-style MCP background spaces, and 16 power tools with native Windows & macOS auto-updates.',
      'hero.dlDefault': 'Download Lucent Browser',
      'hero.allPlatforms': 'All Platforms',
      'hero.pill1': 'Windows & macOS (Apple Silicon / Intel)',
      'hero.pill2': '100% Local-First · Zero Telemetry',
      'hero.pill3': '4 Real-Time Folded-Silk Optical Themes',
      'hero.pill4': 'Direct In-App GitHub Auto-Update',
      'stage.tab1': 'Liquid New Tab & AI',
      'stage.tab2': 'Cached Bilingual Translate',
      'stage.tab3': 'Ego AI Takeover',
      'stage.tab4': 'Raycast Palette (Try Live)',
      'features.eyebrow': 'CORE ARCHITECTURE',
      'features.title': 'Calm Glass Craftsmanship, Serious AI Workstation',
      'features.desc': 'Zero visual clutter. Optical glass surfaces, low-memory hibernation, and native AI built as one.',
      'bento.1.title': 'Tri-Brain AI + Zero-Config Cached Bilingual Translation',
      'bento.1.desc':
        'Use DeepSeek, OpenAI, or local Ollama embeddings. Deep Research, Excel/CSV extraction, video digest, inline Ghost Writer (Alt+/), and dual-engine bilingual translation with instant 2-tier local caching.',
      'bento.2.title': 'Per-Space Proxy, Account Containers & Privacy Shield',
      'bento.2.desc':
        'Independent proxy rules per Space, isolated multi-account containers with colored tab underlines, WebRTC IP leak protection, Canvas noise, and automatic cookie banner dismissal.',
      'bento.3.title': 'Windows ↔ MacBook E2E Encrypted Cloud Sync',
      'bento.3.desc':
        'Zero third-party servers. Encrypt bookmarks, Spaces, vault credentials, and settings locally with AES-256-GCM + PBKDF2-SHA256 via your private GitHub repo, WebDAV, or local folder.',
      'bento.4.title': 'Built for 100+ Tabs & Customizable Liquid Layouts',
      'bento.4.desc':
        'Zero-RAM tab hibernation, visual Tab Deck search, collapsible vertical tab rail, customizable single-row Liquid Glass bar, native Chromium DevTools, and native Apple Silicon acceleration.',
      'suite.eyebrow': 'POWER SUITE · 16 TOOLS',
      'suite.title': '16 Power Tools Inside One Clean Hub',
      'suite.desc': 'Replace dozens of heavy extensions. Press Alt+Shift+P or click the top bar hub anytime.',
      'mcp.title': 'Let AI Agents Operate Real Logged-In Web Apps Safely',
      'mcp.desc':
        'Built-in MCP Server (Stdio & HTTP) connects Antigravity, Claude, and Codex to isolated background Task Spaces that inherit your real sessions without stealing focus — with animated AI cursor and 1-click Takeover HUD.',
      'dl.title': 'Download Lucent Browser',
      'dl.desc': 'Always synced with the latest GitHub Release. Future updates install inside Settings → Software Update.',
      'dl.rec': 'Recommended',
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

  async function copyText(text, msg) {
    try {
      await navigator.clipboard.writeText(text)
      showToast(msg)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      showToast(msg)
    }
  }

  function updateMockClock() {
    const clockEl = document.getElementById('live-clock')
    const dateEl = document.getElementById('live-date')
    if (!clockEl || !dateEl) return
    const now = new Date()
    const h = now.getHours()
    const greeting =
      h < 6 ? '夜色静谧' : h < 12 ? '早安' : h < 14 ? '午安' : h < 19 ? '下午好' : '晚上好'
    clockEl.textContent = now.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
    dateEl.textContent = `${now.toLocaleDateString('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    })} · ${greeting}`
  }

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
        if (plat.includes('mac')) return arch.includes('arm') ? 'mac-arm64' : 'mac-x64'
      } catch {
        // Fall through
      }
    }
    if (isWin) return 'win'
    if (isMac) {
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
        // Default to Apple Silicon on modern Macs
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
          ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5 10.6 4.4v7.1H3V5.5Zm8.6-1.3L21 2.8v8.7h-9.4V4.2ZM3 12.5h7.6v7.1L3 18.5v-6Zm8.6 0H21v8.7l-9.4-1.4v-7.3Z"/></svg>'
          : '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M16.36 12.7c-.02-2.16 1.76-3.2 1.84-3.25-1-1.47-2.57-1.67-3.12-1.7-1.32-.13-2.6.78-3.27.78-.68 0-1.71-.76-2.82-.74-1.45.02-2.8.85-3.54 2.15-1.52 2.63-.39 6.53 1.08 8.66.72 1.04 1.58 2.21 2.71 2.17 1.09-.04 1.5-.7 2.82-.7 1.31 0 1.69.7 2.83.68 1.17-.02 1.91-1.06 2.62-2.11.83-1.21 1.17-2.38 1.19-2.44-.03-.01-2.29-.88-2.34-3.5ZM14.2 6.32c.6-.73 1-1.74.89-2.75-.86.04-1.91.57-2.53 1.3-.55.64-1.04 1.67-.91 2.66.96.08 1.95-.49 2.55-1.21Z"/></svg>'
    }
  }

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

      if (winAsset) state.assets.win = { url: winAsset.browser_download_url, size: winAsset.size }
      if (macArmAsset) state.assets['mac-arm64'] = { url: macArmAsset.browser_download_url, size: macArmAsset.size }
      if (macX64Asset) state.assets['mac-x64'] = { url: macX64Asset.browser_download_url, size: macX64Asset.size }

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
      // Retain built-in fallback links
    }
  }

  let activeFilter = 'all'
  function renderPowerSuite() {
    const grid = document.getElementById('suite-grid')
    if (!grid) return
    grid.innerHTML = ''
    for (const item of POWER_SUITE) {
      const [title, desc] = item[state.lang]
      const el = document.createElement('article')
      el.className = `suite-item liquid-glass-sheet${activeFilter !== 'all' && item.cat !== activeFilter ? ' hidden' : ''}`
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

  function setupPreviewStage() {
    const urls = {
      newtab: 'lucent://newtab',
      bilingual: 'docs.lucent.ai/architecture/local-first',
      ego: 'github.com/wenhpoe/lucent-browser/releases',
      raycast: 'lucent://command-palette'
    }
    const urlText = document.getElementById('mock-url-text')
    document.querySelectorAll('.stage-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const scene = tab.getAttribute('data-scene') || 'newtab'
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
        valEl.textContent = crypto.randomUUID
          ? crypto.randomUUID()
          : '7c9e6679-7425-40de-944b-e07fc1f90ae7'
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
        void copyText(valEl.textContent || '', state.lang === 'zh' ? '已复制结果' : 'Copied result')
      })
    }
    evaluate(input.value)
  }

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

  function setupScrollReveal() {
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
        { threshold: 0.08 }
      )
      reveals.forEach((el) => io.observe(el))
    } else {
      reveals.forEach((el) => el.classList.add('visible'))
    }
  }

  async function init() {
    applyTheme('graphite', false)
    updateMockClock()
    setInterval(updateMockClock, 15000)

    renderPowerSuite()
    setupPowerSuiteFilters()
    setupPreviewStage()
    setupLiveCommandDemo()
    setupScrollReveal()

    document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-theme-pick') || 'graphite'
        applyTheme(id, true)
      })
    })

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
