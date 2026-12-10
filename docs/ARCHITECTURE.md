# Lucent Browser · 系统架构与核心子系统说明（v1.0.0）

> 本文档系统性沉淀 **Lucent Browser v1.0.0** 的多进程架构、视图分层、内存优化机制、三脑 AI 引擎、加密密码库、Chrome 原生能力与 Web 兼容性基线，供后续迭代维护与跨设备排障使用。

---

## 1. 技术栈与目录拓扑

- **运行时与外壳**：Electron 35（`BaseWindow` + 原生多 `WebContentsView`）+ `electron-vite 3` + TypeScript 5.7
- **渲染层 UI**：React 19 + Tailwind CSS v4 + Framer Motion 15 + Zustand 5 + Lucide Icons + WebGL Shader
- **构建与分发**：零第三方重型打包器，自研 Windows 68KB .NET 4.x 自解压安装器与 macOS `.app` / `.dmg` 构建管线

```text
lucent-browser/
├── src/
│   ├── shared/                 # 主进程/渲染进程共享契约
│   │   ├── version.ts          # 单一应用版本常量与默认 GitHub 更新仓库
│   │   ├── types.ts            # 全量数据模型（Tab/Space/Settings/Vault/MCP/Updater）
│   │   └── ipc-channels.ts     # 全量 IPC 通道枚举
│   ├── main/                   # Electron 主进程
│   │   ├── index.ts            # 应用生命周期、Chromium 内存参数、托盘、macOS 菜单、安装器入口
│   │   ├── window/             # WindowRegistry、BrowserManager（核心多标签/空间/布局）、AppIcon
│   │   ├── ipc/                # register-ipc.ts 全量 IPC 路由分发
│   │   ├── ai/                 # Tri-Brain 路由、三级网页提取、阅读/双语翻译、本地语义记忆、Autopilot
│   │   ├── cdp/                # Chromium DevTools Protocol（Network X-Ray、Console、抓包、模拟输入）
│   │   ├── mcp/                # 本地 MCP 服务器、19 工具运行时、@N 语义快照引擎
│   │   ├── data/               # 书签/历史/下载/笔记、会话持久化、加密密码库、表单自动填充
│   │   ├── session/            # Session/代理/拼写、广告拦截引擎、站点权限、Chrome 扩展管理
│   │   ├── settings/           # 配置持久化（API Key 与 MCP Token 经 safeStorage 加密）
│   │   ├── installer/          # 跨平台 Liquid Glass 安装/卸载/自动升级引擎与独立窗口
│   │   └── updater/            # GitHub Releases 应用内自动检测、流式下载与重启升级引擎
│   ├── preload/                # 4 个严格自包含的 .cjs 预加载脚本（无共享 chunk）
│   │   ├── chrome-preload.ts   # 主壳 Chrome UI 桥接
│   │   ├── overlay-preload.ts  # 透明浮层 WebContentsView 桥接
│   │   ├── page-preload.ts     # 注入第三方网页（划词、鼠标手势、密码自动识别与填充浮窗）
│   │   └── installer-preload.ts# 安装/卸载向导窗口桥接
│   └── renderer/               # React 19 前端入口（chrome / overlay / installer 三个 HTML）
├── mcp/                        # 独立零依赖 MCP stdio 桥接、Ego-Lite CLI 与 Skill 模板
├── scripts/                    # Windows/macOS 打包、C# 自解压壳、PE 图标/ICNS 生成脚本
├── assets/icons/               # 品牌图标全套资产（PNG 16–1024 / ICO / ICNS）
└── .github/workflows/          # release.yml 双平台并行编译与 GitHub Release 自动发布
```

---

## 2. Electron 35 多视图分层架构

每个浏览器窗口由一个 `BaseWindow` 承载，内部动态编排多个原生 `WebContentsView`（由 [`BrowserManager`](../src/main/window/browser-manager.ts) 统一管理 Z-Order 与像素级 `setBounds`）：

```text
Z-Order（从底到顶）
┌────────────────────────────────────────────────────────────────┐
│ 4. overlayView（按需挂载，透明背景）                              │
│    右键菜单 / 命令面板 / Popover / 划词条 / 页内查找 / 密码提示   │
├────────────────────────────────────────────────────────────────┤
│ 3. peekView（按需挂载，Shift+Click 轻窗预览）                     │
├────────────────────────────────────────────────────────────────┤
│ 2. activeTabView（+ 可选 splitTabView + 原生内嵌 devtoolsView）   │
│    圆角 17px，精确扣除顶栏、左侧栏、AI 侧栏与 DevTools 尺寸        │
├────────────────────────────────────────────────────────────────┤
│ 1. chromeView（全窗口底壳，始终位于最底层）                       │
│    WebGL 动态光影画布 + TopBar + VerticalTabRail + AI 侧栏 + 内置页│
└────────────────────────────────────────────────────────────────┘
```

> **后台隐形截图技巧**：当 MCP 对后台非活跃 AI 任务空间的标签页执行 `lucent_screenshot` 时，系统将该标签的 `WebContentsView` 短暂置于 `chromeView` 下方（Z-Index 0，被不透明主界面遮挡），待 Chromium 完成合成帧渲染后调用 `capturePage()`，再立即摘除视图——全程**完全不闪烁、不抢占用户焦点**。

> **Preload 构建铁律**：[`electron.vite.config.ts`](../electron.vite.config.ts) 保证 `out/preload/` 产出且仅产出 4 个完全自包含的 `.cjs` 文件（`chrome-preload.cjs`、`overlay-preload.cjs`、`page-preload.cjs`、`installer-preload.cjs`），禁止拆分 `chunks/`，避免 Electron 沙箱下预加载相对导入失败。

---

## 3. 内存与性能极致优化体系（Memory Saver）

面对多标签重度使用场景，Lucent 从 **Chromium 进程层、标签生命周期、渲染层、浮层回收** 四个维度联合降耗：

1. **Chromium 启动参数优化（[`src/main/index.ts`](../src/main/index.ts)）**：
   - `enable-features=QuickIntensiveWakeUpThrottlingAfterLoading`：后台标签加载完毕后快速进入强定时器节流；
   - `disable-features=BackForwardCache,SpareRendererForSitePerProcess`：禁用占用巨量内存的 BFCache 与闲置备用渲染进程；
   - `renderer-process-limit=6`、`gpu-program-cache-size-kb=16384`、`disk-cache-size=120MB`、`media-cache-size=40MB`。
2. **LRU 后台标签自动休眠（Hibernation）**：
   - 默认活跃标签上限 `maxActiveTabs = 6`、空闲休眠阈值 `10 分钟`（均可在性能设置调节）；
   - 自动保护当前活跃页、分屏页、固定标签（Pinned）、音频播放中标签与 AI 任务标签；
   - 休眠时销毁底层 `WebContentsView` 彻底释放渲染进程内存，保留 URL、标题、Favicon、缩略图与分组位置，点击瞬间无缝重载恢复；支持在顶栏**性能监控悬浮框**实时查看每标签内存并**一键释放全部后台标签**。
3. **WebGL 与 Overlay 闲置回收**：
   - 浏览器进入普通外部网页时，`WebGLFluidBackdrop` 检测到 `occludedByWebpage=true` 后自动休眠渲染循环；
   - 透明 `overlayView` 在隐藏空闲 **45 秒**（`OVERLAY_IDLE_RECLAIM_MS`）后自动从窗口卸载并回收资源，唤醒时即时重建；
   - 关闭 DevTools 或 X-Ray 时主动 `detach` CDP 调试器，消除协议监听开销。
4. **前端状态隔离**：
   - Zustand 全链路采用细粒度 Selector，AI 流式吐字时不会触发顶栏、标签条或垂直栏重渲染。

---

## 4. 三脑协同 AI 架构与深度网页感知

- **三脑智能路由（[`tri-brain-router.ts`](../src/main/ai/tri-brain-router.ts)）**：
  - **Brain 1 · DeepSeek**：主力文本总结、多标签横向对比与 DeepSeek-R1 思维链（折叠展示）；
  - **Brain 2 · OpenAI**：视觉截屏理解（`capturePage`）与多模态分析；
  - **Brain 0 · 本地语义记忆（[`semantic-memory.ts`](../src/main/ai/semantic-memory.ts)）**：支持本地 Ollama Embedding 或内置离线向量，实现历史浏览内容的离线语义检索。
- **三级页面内容提取（[`page-extractor.ts`](../src/main/ai/page-extractor.ts)）**：
  1. 主进程 `linkedom` + `@mozilla/readability` + `turndown`（无视目标站点 CSP）；
  2. SPA 动态渲染可见文本 DOM Walker 兜底；
  3. 视口截屏视觉输入。
- **Network X-Ray 透视（[`cdp-manager.ts`](../src/main/cdp/cdp-manager.ts)）**：基于原生 CDP 实时拦截 HTTP/HTTPS 请求（含完整请求头、响应头与 Fetch/XHR JSON 响应体），既可用于排查接口，也可一键将结构化 JSON 喂给 AI 精准解读。
- **AI Autopilot（[`autopilot-agent.ts`](../src/main/ai/autopilot-agent.ts)）**：内置 CDP 网页自动执行代理，支持分步执行日志与随时中止。

---

## 5. 加密密码库（Password Vault）与表单自动填充

核心实现位于 [`password-vault.ts`](../src/main/data/password-vault.ts) 与 [`page-preload.ts`](../src/preload/page-preload.ts)：

- **双层安全架构**：
  - 默认模式：使用系统原生 `safeStorage`（Windows DPAPI / macOS Keychain）加密所有账号密码与 TOTP 密钥；
  - **自定义主密码锁屏保护**：用户设置独立主密码后，通过 `scrypt` 派生 KEK，并使用 **AES-256-GCM** 封装 32 字节数据加密密钥（DEK），支持自定义空闲自动锁定分钟数与一键锁屏。
- **完整日常能力**：
  - 内置 **RFC 6238 TOTP 动态验证码**生成与倒计时一键复制；
  - 强密码生成器、密码强度与重复密码体检、CSV 导入/导出与从夸克/Chromium 浏览器一键迁移；
  - 登录表单智能检测保存（右上浮动横幅）+ 点击账号/密码框触发精致液态玻璃自动填充浮窗；**防重复弹窗机制**：用户刚选完并完成一键填入后，在同一次聚焦会话中不再重复弹出。

---

## 6. 日常浏览器完整能力与标准 Web 兼容性

- **多空间（Spaces）与会话隔离（[`session-manager.ts`](../src/main/session/session-manager.ts)）**：
  - 默认空间共享主持久化分区 `persist:lucent`；可创建 Cookie 独立隔离空间 `persist:lucent-space-<id>`；
  - 支持无痕窗口（纯内存分区 `lucent-incognito-<id>`，关闭即彻底销毁零落盘）；
  - 支持 `Alt + S` 空间快速切换总览、`Ctrl/⌘ + Shift + A` 全量标签卡片总览（TabDeck）、工作空间会话模板保存/一键恢复。
- **Chrome 原生核心功能补齐**：
  - 多级文件夹书签栏（支持 Netscape HTML 导入/导出）、浏览历史、下载管理器（暂停/恢复/取消/打开目录）、表单常用资料自动填充、站点权限控制（摄像头/麦克风/定位/通知/剪贴板）、内置规则级广告护盾（[`adblock-engine.ts`](../src/main/session/adblock-engine.ts)）、Chrome 解压扩展加载（[`extension-manager.ts`](../src/main/session/extension-manager.ts)）、全局媒体控制与画中画、系统代理（Direct / System / PAC / HTTP / SOCKS5）、拼写检查、鼠标手势、沉浸式阅读模式与双语对照翻译、系统默认浏览器注册、Windows 托盘图标与 macOS 原生应用菜单/Dock/菜单栏托盘。
- **标准 Web 兼容性修正**：
  - **完整保留真实 Chromium User-Agent 与 `Sec-CH-UA` Client Hints 一致性**（不做伪造篡改），确保 Cloudflare Turnstile 等现代安全校验与 OAuth 登录页 100% 符合标准 Web 规范；
  - 完整支持多窗口 `window.open` / OAuth 弹窗回调与 `open-url` 协议拉起。
