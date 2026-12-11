(() => {
  const REPO = 'wenhpoe/lucent-browser'
  const FALLBACK_VERSION = 'v1.3.0'

  // Exact Real Lucent Browser Themes (from src/renderer/styles/themes.ts)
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
        '--bg-surface': 'rgba(20, 22, 30, 0.68)',
        '--bg-surface-solid': 'rgba(20, 22, 30, 0.90)',
        '--bg-glass': 'rgba(24, 26, 36, 0.56)',
        '--bg-glass-strong': 'rgba(18, 20, 28, 0.84)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.08)',
        '--bg-subtle': 'rgba(255, 255, 255, 0.065)',
        '--bg-hover': 'rgba(255, 255, 255, 0.11)',
        '--bg-active': 'rgba(255, 255, 255, 0.15)',
        '--border': 'rgba(255, 255, 255, 0.14)',
        '--border-strong': 'rgba(255, 255, 255, 0.24)',
        '--border-hairline': 'rgba(255, 255, 255, 0.09)',
        '--glass-divider': 'rgba(255, 255, 255, 0.12)',
        '--specular': 'rgba(255, 255, 255, 0.24)',
        '--specular-soft': 'rgba(255, 255, 255, 0.08)',
        '--hero-text': '#f8fafc',
        '--hero-text-sub': 'rgba(241, 245, 249, 0.78)',
        '--text-primary': '#f8fafc',
        '--text-secondary': '#cbd5e1',
        '--text-muted': '#94a3b8',
        '--accent': '#f8fafc',
        '--accent-fg': '#090b10',
        '--tint': '#e2cfa8',
        '--tint-soft': 'rgba(226, 207, 168, 0.14)',
        '--tint-border': 'rgba(226, 207, 168, 0.34)',
        '--shadow-glass': '0 16px 44px rgba(0, 0, 0, 0.42), 0 2px 10px rgba(0, 0, 0, 0.24)',
        '--shadow-float': '0 30px 80px rgba(0, 0, 0, 0.56), 0 4px 18px rgba(0, 0, 0, 0.32)',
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
        '--bg-surface': 'rgba(255, 255, 255, 0.72)',
        '--bg-surface-solid': 'rgba(255, 255, 255, 0.90)',
        '--bg-glass': 'rgba(255, 255, 255, 0.62)',
        '--bg-glass-strong': 'rgba(255, 255, 255, 0.86)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.60)',
        '--bg-subtle': 'rgba(15, 23, 42, 0.055)',
        '--bg-hover': 'rgba(15, 23, 42, 0.09)',
        '--bg-active': 'rgba(255, 255, 255, 0.90)',
        '--border': 'rgba(255, 255, 255, 0.54)',
        '--border-strong': 'rgba(255, 255, 255, 0.78)',
        '--border-hairline': 'rgba(15, 23, 42, 0.09)',
        '--glass-divider': 'rgba(15, 23, 42, 0.12)',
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
        '--tint-soft': 'rgba(29, 78, 216, 0.11)',
        '--tint-border': 'rgba(29, 78, 216, 0.28)',
        '--shadow-glass': '0 14px 38px rgba(10, 26, 58, 0.16), 0 2px 8px rgba(10, 26, 58, 0.08)',
        '--shadow-float': '0 26px 68px rgba(10, 26, 58, 0.24), 0 4px 16px rgba(10, 26, 58, 0.12)',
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
        '--bg-surface': 'rgba(255, 252, 253, 0.74)',
        '--bg-surface-solid': 'rgba(255, 252, 253, 0.92)',
        '--bg-glass': 'rgba(255, 252, 253, 0.62)',
        '--bg-glass-strong': 'rgba(255, 252, 253, 0.88)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.60)',
        '--bg-subtle': 'rgba(42, 28, 64, 0.06)',
        '--bg-hover': 'rgba(42, 28, 64, 0.095)',
        '--bg-active': 'rgba(255, 255, 255, 0.92)',
        '--border': 'rgba(255, 255, 255, 0.54)',
        '--border-strong': 'rgba(255, 255, 255, 0.78)',
        '--border-hairline': 'rgba(42, 28, 64, 0.10)',
        '--glass-divider': 'rgba(42, 28, 64, 0.12)',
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
        '--tint-soft': 'rgba(109, 68, 166, 0.11)',
        '--tint-border': 'rgba(109, 68, 166, 0.28)',
        '--shadow-glass': '0 14px 38px rgba(32, 18, 56, 0.20), 0 2px 8px rgba(32, 18, 56, 0.10)',
        '--shadow-float': '0 26px 68px rgba(32, 18, 56, 0.28), 0 4px 16px rgba(32, 18, 56, 0.14)',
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
        '--bg-surface': 'rgba(252, 253, 250, 0.74)',
        '--bg-surface-solid': 'rgba(252, 253, 250, 0.92)',
        '--bg-glass': 'rgba(252, 253, 250, 0.62)',
        '--bg-glass-strong': 'rgba(252, 253, 250, 0.88)',
        '--bg-glass-tile': 'rgba(255, 255, 255, 0.60)',
        '--bg-subtle': 'rgba(18, 44, 34, 0.06)',
        '--bg-hover': 'rgba(18, 44, 34, 0.095)',
        '--bg-active': 'rgba(255, 255, 253, 0.92)',
        '--border': 'rgba(255, 255, 255, 0.54)',
        '--border-strong': 'rgba(255, 255, 255, 0.78)',
        '--border-hairline': 'rgba(18, 44, 34, 0.10)',
        '--glass-divider': 'rgba(18, 44, 34, 0.12)',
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
        '--tint-soft': 'rgba(29, 107, 82, 0.11)',
        '--tint-border': 'rgba(29, 107, 82, 0.28)',
        '--shadow-glass': '0 14px 38px rgba(10, 32, 24, 0.20), 0 2px 8px rgba(10, 32, 24, 0.10)',
        '--shadow-float': '0 26px 68px rgba(10, 32, 24, 0.28), 0 4px 16px rgba(10, 32, 24, 0.14)',
        '--code-text': '#18362a'
      }
    }
  }

  // High-Res Banding-Free 3D Folded-Silk Baker (Rendered ONCE per theme, ZERO flicker!)
  const cachedSilkUrls = new Map()
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
  const smoothstep = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0))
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
    const w = 520
    const h = 294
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

        // Deterministic micro-dither eliminates 8-bit gradient banding
        const dither = ((((x * 374761393 + y * 668265263) ^ (x * y)) & 255) / 255 - 0.5) * 0.004
        data[ptr++] = Math.round(clamp01(r * vig + dither) * 255)
        data[ptr++] = Math.round(clamp01(g * vig + dither) * 255)
        data[ptr++] = Math.round(clamp01(b * vig + dither) * 255)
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
    hubCat: 'capture',
    releaseTag: FALLBACK_VERSION,
    assets: {
      win: {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-Setup-1.3.0.exe`,
        size: 135840244
      },
      'mac-arm64': {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-1.3.0-mac-arm64.dmg`,
        size: 121631289
      },
      'mac-x64': {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-1.3.0-mac-x64.dmg`,
        size: 128770000
      },
      android: {
        url: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/Lucent-Browser-1.3.0-android.apk`,
        size: 12500000
      }
    }
  }

  const POWER_SUITE = [
    {
      cat: 'capture',
      kbd: 'Alt+⇧+F',
      zh: ['长截图 & 马赛克标注画板', '可视区与自动滚屏长图拼接，内置箭头、方框、马赛克打码与套壳导出 PNG。'],
      en: ['Full-Page Screenshot & Annotator', 'Auto-scroll long capture with arrows, boxes, mosaic blur, and shadowed PNG export.']
    },
    {
      cat: 'capture',
      kbd: 'Alt+⇧+D',
      zh: ['磁吸拖拽中转台 & 剪贴板历史', '贴边吸附暂存图片、链接、文本与剪贴板历史，跨标签自由拖入拖出。'],
      en: ['Magnetic Drop Shelf & Clipboard', 'Edge-docked shelf to drag images, links, and clipboard history across webpages.']
    },
    {
      cat: 'capture',
      kbd: '4-Grid',
      zh: ['多格自由平铺工作台', '双列、双行、三栏、四宫格原生 WebContentsView 真平铺，支持保存布局预设。'],
      en: ['Multi-Tile Live Workspace', '2-col, 2-row, 3-pane, and 4-grid live view tiling with saved layout presets.']
    },
    {
      cat: 'capture',
      kbd: 'Alt+⇧+M',
      zh: ['置顶悬浮小窗 & 全局老板键', '复用登录态独立置顶悬浮（Web 画中画），配合 Alt+Shift+H 全局一键隐身。'],
      en: ['Floating Mini Window & Boss Key', 'Session-sharing floating Web PiP plus instant global hide/restore (Alt+Shift+H).']
    },
    {
      cat: 'privacy',
      kbd: 'Space',
      zh: ['分空间独立代理与路由', '每个工作空间独立选择继承全局、直连或自定义代理，切换空间自动生效。'],
      en: ['Per-Space Proxy & Routing', 'Assign inherit, direct, or custom proxy per workspace with instant switching.']
    },
    {
      cat: 'privacy',
      kbd: 'Container',
      zh: ['同站多账号隔离容器', '独立 Cookie/Storage 分区搭配彩色底线标识，同一网站多号同时在线不串号。'],
      en: ['Multi-Account Site Containers', 'Isolated partitions with colored underlines for simultaneous accounts on any site.']
    },
    {
      cat: 'privacy',
      kbd: 'Shield',
      zh: ['主动隐私盾 & 自动拒 Cookie', '防 WebRTC IP 泄漏、Canvas 指纹噪声扰动，并自动消除网站 Cookie 同意弹窗。'],
      en: ['Privacy Shield & Cookie Dismisser', 'Blocks WebRTC leaks, adds Canvas noise, and auto-rejects cookie banners.']
    },
    {
      cat: 'reading',
      kbd: 'Offline',
      zh: ['防 404 本地离线永久归档', '将文章与图片内联为自包含单文件 HTML 永久收藏至本地，支持全文检索。'],
      en: ['Anti-404 Local Offline Archive', 'Saves articles with inlined images into searchable self-contained HTML archives.']
    },
    {
      cat: 'reading',
      kbd: '300%',
      zh: ['单标签音量增强 & 倍速记忆', 'Web Audio 增益突破 300% 音量上限，并按站点自动记忆视频播放倍速。'],
      en: ['300% Volume Boost & Speed Memory', 'Web Audio GainNode up to 300% per tab plus automatic per-domain video speed.']
    },
    {
      cat: 'reading',
      kbd: 'Alt+⇧+R',
      zh: ['网页自然语音朗读 (TTS)', '自动提取正文逐段朗读，页面内同步高亮滚动，解放双眼听长文。'],
      en: ['Natural Voice Read Aloud (TTS)', 'Reads paragraphs aloud with synchronized in-page highlighting and auto-scroll.']
    },
    {
      cat: 'reading',
      kbd: 'RSS+AI',
      zh: ['内置 RSS / GitHub 阅读器 + 早报', '聚合博客与开源仓库更新，一键生成「3 分钟 AI 每日精选早报」。'],
      en: ['Built-in RSS & AI Morning Brief', 'Follow blogs and GitHub Releases with 1-click 3-minute AI daily digests.']
    },
    {
      cat: 'reading',
      kbd: 'Focus',
      zh: ['专注防沉迷 + 番茄钟 + 白噪音', '番茄钟期间屏蔽干扰站点，内置零素材 Web Audio 雨声 / 壁炉 / 咖啡馆白噪音。'],
      en: ['Focus Guard, Pomodoro & Ambience', 'Distraction blocklist, countdown timer, and procedural ambient soundscapes.']
    },
    {
      cat: 'dev',
      kbd: 'X-Ray',
      zh: ['X-Ray 接口重放与本地 JSON Mock', '编辑 Header/Body 重放请求、复制 cURL，并基于 CDP 拦截返回本地 Mock。'],
      en: ['X-Ray HTTP Replay & Local Mock', 'Edit and replay requests, copy cURL, or mock JSON responses live via CDP.']
    },
    {
      cat: 'dev',
      kbd: 'CDP',
      zh: ['多设备响应式仿真 & 弱网限速', '一键切换 iPhone / iPad / Android 视口与 UA，支持模拟 3G 弱网或离线调试。'],
      en: ['Responsive Device & 3G Emulation', 'Instant mobile viewports, UA switching, and 3G/offline network throttling.']
    },
    {
      cat: 'dev',
      kbd: 'AES-256',
      zh: ['端到端加密跨端云同步', '本地 AES-256-GCM 加密，经由私有 GitHub / WebDAV 同步 Windows 与 MacBook。'],
      en: ['E2E Encrypted Cross-Device Sync', 'Local AES-256-GCM sync between Windows and macOS via private GitHub or WebDAV.']
    },
    {
      cat: 'dev',
      kbd: 'Ctrl+K',
      zh: ['Raycast 级超级命令面板', '数学算式、实时汇率/单位换算、Base64/UUID 编解码、取色器与站点直达。'],
      en: ['Raycast-Grade Command Palette', 'Instant math, FX/unit converter, Base64/UUID tools, EyeDropper, and site bangs.']
    }
  ]

  const I18N = {
    zh: {
      'nav.ai': 'AI 与双语',
      'nav.mcp': 'MCP 接管',
      'nav.hub': '百宝箱',
      'nav.download': '下载',
      'nav.get': '立即下载',
      'hero.kicker': 'Windows & macOS 原生 · 开源本地优先',
      'hero.title1': '纯净如光，',
      'hero.title2': '本地优先 AI 浏览器。',
      'hero.lead':
        '融合 Optical Glass 2.0 光学玻璃质感、三脑 AI 深度引擎、Ego 级 MCP 后台空间接管与 16 项内置效率工具——克制、安静，却在需要时释放全部掌控力。',
      'hero.dlDefault': '下载 Lucent Browser',
      'hero.otherPlatforms': '全部平台安装包',
      'hero.m1': '端到端 AES-256 加密同步',
      'hero.m2': '免装扩展的内置百宝箱',
      'hero.m3': '双语对照两级本地缓存',
      'ch1.title': 'AI 原生融入，却始终安静克制',
      'ch1.desc':
        '不再反复复制粘贴到外部聊天框。无论是长文双语阅读、表格抓取导出 Excel，还是深度全网调研，一切都在当前页面就地完成。',
      'ch2.title': '让 AI Agent 在后台空间真实操作网页',
      'ch2.desc':
        '原生内置 MCP Server（Stdio 桥接与本地 HTTP），可无缝接入 Antigravity、Claude、Codex。Agent 在独立后台任务空间继承你的真实登录态执行操作，不抢占焦点，随时可一键人工接管。',
      'hub.title': '16 项内置百宝箱，取代几十个臃肿插件',
      'hub.desc': '全能力收敛在顶栏单一入口（Alt+Shift+P），按需展开，绝不破坏浏览器的呼吸感。',
      'dl.title': '开始使用 Lucent',
      'dl.desc': '页面实时直连 GitHub Releases 最新正式版本。安装完成后，后续可在「设置 → 软件更新」内一键静默升级。'
    },
    en: {
      'nav.ai': 'AI & Translate',
      'nav.mcp': 'MCP Agents',
      'nav.hub': 'Power Hub',
      'nav.download': 'Download',
      'nav.get': 'Download',
      'hero.kicker': 'Native Windows & macOS · Open Source Local-First',
      'hero.title1': 'Pure as Light.',
      'hero.title2': 'Local-First AI Browser.',
      'hero.lead':
        'Optical Glass 2.0 craftsmanship paired with Tri-Brain AI, Ego-style MCP background spaces, and 16 built-in power tools — calm by default, unstoppable when you need it.',
      'hero.dlDefault': 'Download Lucent Browser',
      'hero.otherPlatforms': 'All Platforms',
      'hero.m1': 'E2E AES-256 Encrypted Sync',
      'hero.m2': 'Zero-Extension Power Suite',
      'hero.m3': '2-Tier Local Bilingual Cache',
      'ch1.title': 'Native AI, Effortlessly Restrained',
      'ch1.desc':
        'Stop copy-pasting between tabs and chat windows. Read bilingually with instant local caching, extract tables to Excel, or run multi-source research right where you read.',
      'ch2.title': 'Let AI Agents Operate Logged-In Web Apps Safely',
      'ch2.desc':
        'Built-in MCP Server (Stdio & HTTP) connects Antigravity, Claude, and Codex to isolated background spaces that inherit real sessions without stealing focus — with 1-click Takeover.',
      'hub.title': '16 Built-in Power Tools, One Calm Hub',
      'hub.desc': 'Press Alt+Shift+P anytime. Zero toolbar clutter, zero sluggish extension bloat.',
      'dl.title': 'Get Started with Lucent',
      'dl.desc': 'Synced directly with GitHub Releases. Future updates install inside Settings → Software Update.'
    }
  }

  let toastTimer = null
  function showToast(msg) {
    const el = document.getElementById('toast')
    if (!el) return
    el.textContent = msg
    el.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), 2000)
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

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return ''
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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
      showToast(state.lang === 'zh' ? `已切换至「${theme.name}」` : `Theme: ${theme.name}`)
    }
  }

  function renderPowerHub() {
    const list = document.getElementById('hub-list')
    if (!list) return
    list.innerHTML = ''
    const items = POWER_SUITE.filter((item) => item.cat === state.hubCat)
    for (const item of items) {
      const [title, desc] = item[state.lang]
      const card = document.createElement('article')
      card.className = 'hub-tool'
      card.innerHTML = `
        <div class="hub-tool-top">
          <h4></h4>
          <span class="kbd">${item.kbd}</span>
        </div>
        <p></p>
      `
      card.querySelector('h4').textContent = title
      card.querySelector('p').textContent = desc
      list.appendChild(card)
    }
  }

  function setupPowerHub() {
    document.querySelectorAll('[data-hub-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.hubCat = btn.getAttribute('data-hub-cat') || 'capture'
        document.querySelectorAll('[data-hub-cat]').forEach((b) => b.classList.remove('active'))
        btn.classList.add('active')
        renderPowerHub()
      })
    })
    renderPowerHub()
  }

  function setupHeroScenes() {
    const urls = {
      newtab: 'lucent://newtab',
      tiles: 'lucent://workspace/4-grid',
      deck: 'lucent://tab-deck'
    }
    const urlEl = document.getElementById('hero-url-text')
    document.querySelectorAll('[data-scene-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-scene-btn') || 'newtab'
        document.querySelectorAll('[data-scene-btn]').forEach((b) => b.classList.remove('active'))
        btn.classList.add('active')
        document.querySelectorAll('[data-hero-scene]').forEach((s) => {
          s.classList.toggle('active', s.getAttribute('data-hero-scene') === key)
        })
        if (urlEl && urls[key]) urlEl.textContent = urls[key]
      })
    })
  }

  function setupInteractiveChapters() {
    // Chapter 01: Live 0ms Bilingual Cache Toggle Demo
    const trBtn = document.getElementById('demo-bilingual-btn')
    const trLabel = document.getElementById('demo-bilingual-label')
    const trStatus = document.getElementById('bilingual-status')
    const article = document.getElementById('demo-article')
    if (trBtn && article) {
      let visible = true
      trBtn.addEventListener('click', () => {
        visible = !visible
        article.classList.toggle('tr-hidden', !visible)
        trBtn.classList.toggle('active', visible)
        if (trLabel) trLabel.textContent = visible ? '隐藏双语' : '0ms 恢复双语'
        if (trStatus) {
          trStatus.textContent = visible
            ? '已从本地缓存 0ms 瞬速恢复译文 · 零网络请求'
            : '译文已保留在内存中 · 再次点击无需重新翻译'
        }
      })
    }

    // Chapter 02: Live Ego Takeover / Hand-Back Toggle Demo
    const egoBtn = document.getElementById('ego-takeover-btn')
    const egoCard = document.getElementById('ego-demo-card')
    const egoPill = document.getElementById('ego-mode-pill')
    const egoTitle = document.getElementById('ego-hud-title')
    const egoSub = document.getElementById('ego-hud-sub')
    if (egoBtn && egoCard) {
      let humanControl = false
      egoBtn.addEventListener('click', () => {
        humanControl = !humanControl
        egoCard.classList.toggle('user-control', humanControl)
        egoBtn.textContent = humanControl ? '交还给 Agent' : '接管'
        if (egoPill) egoPill.textContent = humanControl ? '你正在控制' : 'Agent 控制中'
        if (egoTitle) egoTitle.textContent = humanControl ? '已暂停自动操作' : '自动化任务执行中'
        if (egoSub) {
          egoSub.textContent = humanControl
            ? '你现在可直接点击与输入页面'
            : '页面输入已防误触锁定'
        }
      })
    }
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

  function setupRaycastBar() {
    const input = document.getElementById('live-cmd-input')
    const kindEl = document.getElementById('live-cmd-kind')
    const valEl = document.getElementById('live-cmd-value')
    const copyBtn = document.getElementById('live-cmd-copy')
    if (!input || !kindEl || !valEl) return
    const rates = { usd: 7.24, eur: 7.82, jpy: 0.048, gbp: 9.18, hkd: 0.93 }

    function evaluate(raw) {
      const q = raw.trim()
      if (!q) {
        kindEl.textContent = 'Ctrl+K'
        valEl.textContent = '—'
        return
      }
      if (/^uuid$/i.test(q)) {
        kindEl.textContent = 'UUID'
        valEl.textContent = crypto.randomUUID
          ? crypto.randomUUID().slice(0, 18) + '…'
          : '7c9e6679-7425-40de'
        return
      }
      const b64 = q.match(/^b64\s+(.+)$/i)
      if (b64) {
        kindEl.textContent = 'Base64'
        try {
          valEl.textContent = btoa(unescape(encodeURIComponent(b64[1])))
        } catch {
          valEl.textContent = 'Error'
        }
        return
      }
      const fx = q.match(/^(\d+(?:\.\d+)?)\s*(usd|eur|jpy|gbp|hkd)$/i)
      if (fx) {
        kindEl.textContent = `${fx[2].toUpperCase()}→CNY`
        valEl.textContent = `¥ ${(Number(fx[1]) * rates[fx[2].toLowerCase()]).toFixed(2)}`
        return
      }
      const math = safeMathEval(q)
      if (math !== null) {
        kindEl.textContent = '数学计算'
        valEl.textContent = math
        return
      }
      kindEl.textContent = '快捷直达'
      valEl.textContent = q
    }

    input.addEventListener('input', () => evaluate(input.value))
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        void copyText(valEl.textContent || '', '已复制结果')
      })
    }
    evaluate(input.value)
  }

  function updateMockClock() {
    const clockEl = document.getElementById('live-clock')
    const dateEl = document.getElementById('live-date')
    if (!clockEl || !dateEl) return
    const now = new Date()
    const h = now.getHours()
    const g = h < 6 ? '夜色静谧' : h < 12 ? '早安' : h < 14 ? '午安' : h < 19 ? '下午好' : '晚上好'
    clockEl.textContent = now.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
    dateEl.textContent = `${now.toLocaleDateString('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    })} · ${g}`
  }

  async function detectVisitorPlatform() {
    const ua = navigator.userAgent || ''
    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
      try {
        const hints = await navigator.userAgentData.getHighEntropyValues(['platform', 'architecture'])
        const p = String(hints.platform || '').toLowerCase()
        const a = String(hints.architecture || '').toLowerCase()
        if (p.includes('win')) return 'win'
        if (p.includes('mac')) return a.includes('arm') ? 'mac-arm64' : 'mac-x64'
      } catch {
        // Fall through
      }
    }
    if (/Android/i.test(ua)) return 'android'
    if (/Windows/i.test(ua)) return 'win'
    if (/Macintosh|Mac OS X/i.test(ua)) {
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
        // Default to Apple Silicon
      }
      return 'mac-arm64'
    }
    return 'win'
  }

  function applyPlatformHighlight() {
    const plat = state.platform
    document.querySelectorAll('.dl-row').forEach((row) => {
      row.classList.toggle('recommended', row.getAttribute('data-platform') === plat)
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
        win: '下载 Windows 版',
        'mac-arm64': '下载 macOS (Apple Silicon)',
        'mac-x64': '下载 macOS (Intel)',
        android: '下载 Android 手机版 (.apk)'
      },
      en: {
        win: 'Download for Windows',
        'mac-arm64': 'Download for Apple Silicon',
        'mac-x64': 'Download for Intel Mac',
        android: 'Download for Android (.apk)'
      }
    }
    heroLabel.textContent = labels[state.lang][plat] || labels[state.lang].win
    const sizeText = formatSize(asset.size)
    heroMeta.textContent = sizeText ? `${state.releaseTag} · ${sizeText}` : state.releaseTag

    if (heroIcon) {
      heroIcon.innerHTML =
        plat === 'android'
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.6 9.48 19.44 6.3a.63.63 0 0 0-1.09-.63l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.63.63 0 0 0-1.09.63L6.4 9.48A10.81 10.81 0 0 0 1 18h22a10.81 10.81 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z"/></svg>'
          : plat === 'win'
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5 10.6 4.4v7.1H3V5.5Zm8.6-1.3L21 2.8v8.7h-9.4V4.2ZM3 12.5h7.6v7.1L3 18.5v-6Zm8.6 0H21v8.7l-9.4-1.4v-7.3Z"/></svg>'
            : '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16.36 12.7c-.02-2.16 1.76-3.2 1.84-3.25-1-1.47-2.57-1.67-3.12-1.7-1.32-.13-2.6.78-3.27.78-.68 0-1.71-.76-2.82-.74-1.45.02-2.8.85-3.54 2.15-1.52 2.63-.39 6.53 1.08 8.66.72 1.04 1.58 2.21 2.71 2.17 1.09-.04 1.5-.7 2.82-.7 1.31 0 1.69.7 2.83.68 1.17-.02 1.91-1.06 2.62-2.11.83-1.21 1.17-2.38 1.19-2.44-.03-.01-2.29-.88-2.34-3.5ZM14.2 6.32c.6-.73 1-1.74.89-2.75-.86.04-1.91.57-2.53 1.3-.55.64-1.04 1.67-.91 2.66.96.08 1.95-.49 2.55-1.21Z"/></svg>'
    }
  }

  async function fetchReleaseMetadata() {
    // 1. Prefer same-origin latest.json generated by GitHub Pages CI (0 API rate limit, works behind shared proxies)
    try {
      const localRes = await fetch(`./latest.json?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' })
      if (localRes.ok) {
        const localData = await localRes.json()
        if (localData?.tag_name && Array.isArray(localData.assets) && localData.assets.length > 0) {
          return localData
        }
      }
    } catch {
      // Fallback to GitHub REST API below
    }

    // 2. Fallback to GitHub REST API when same-origin manifest is absent
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    })
    if (!res.ok) return null
    return await res.json()
  }

  async function hydrateLatestRelease() {
    try {
      const data = await fetchReleaseMetadata()
      if (!data) return
      const tag = data.tag_name || FALLBACK_VERSION
      state.releaseTag = tag

      document.querySelectorAll('[data-release-tag]').forEach((el) => {
        el.textContent = tag
      })

      const assets = Array.isArray(data.assets) ? data.assets : []
      const winAsset = assets.find((a) => /\.exe$/i.test(a.name))
      const macArmAsset = assets.find((a) => /arm64\.dmg$/i.test(a.name))
      const macX64Asset = assets.find((a) => /x64\.dmg$/i.test(a.name))
      const androidAsset = assets.find((a) => /\.apk$/i.test(a.name))

      if (winAsset) state.assets.win = { url: winAsset.browser_download_url, size: winAsset.size }
      if (macArmAsset) state.assets['mac-arm64'] = { url: macArmAsset.browser_download_url, size: macArmAsset.size }
      if (macX64Asset) state.assets['mac-x64'] = { url: macX64Asset.browser_download_url, size: macX64Asset.size }
      if (androidAsset) state.assets.android = { url: androidAsset.browser_download_url, size: androidAsset.size }

      for (const key of ['win', 'mac-arm64', 'mac-x64', 'android']) {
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
          .slice(0, 3)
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
      // Keep rock-solid fallback links
    }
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

    renderPowerHub()
    applyPlatformHighlight()
  }

  async function init() {
    applyTheme('graphite', false)
    updateMockClock()
    setInterval(updateMockClock, 15000)

    setupHeroScenes()
    setupInteractiveChapters()
    setupPowerHub()
    setupRaycastBar()

    // Calm scroll-triggered glass header elevation
    const header = document.getElementById('site-header')
    const syncHeader = () => {
      if (header) header.classList.toggle('scrolled', window.scrollY > 24)
    }
    window.addEventListener('scroll', syncHeader, { passive: true })
    syncHeader()

    document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.getAttribute('data-theme-pick') || 'graphite', true)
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
        void copyText(
          JSON.stringify(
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
          ),
          '已复制 MCP 配置模板'
        )
      })
    }

    const copyXattr = document.getElementById('copy-xattr-btn')
    if (copyXattr) {
      copyXattr.addEventListener('click', () => {
        void copyText('xattr -cr "/Applications/Lucent Browser.app"', '已复制 macOS 终端命令')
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
