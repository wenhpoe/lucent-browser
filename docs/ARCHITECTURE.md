# Lucent Browser · 系统架构与核心子系统说明（v1.3.0）

> 本文档系统性沉淀 **Lucent Browser v1.3.0**（Windows / macOS / Android 三端）的多进程架构、视图分层、内存与无 GPU 兼容体系、三脑 AI Power Suite、16 项效率百宝箱、加密密码库、纯净 Chrome 原生 DevTools、GitHub E2EE 云同步与标准 Web 兼容性基线。

---

## 1. 技术栈与目录拓扑

- **桌面端运行时与外壳**：**Electron `39.8.10`**（`BaseWindow` + 原生多 `WebContentsView`，兼容 macOS Tahoe Metal 合成器）+ `electron-vite 3` + TypeScript 5.7
- **桌面端渲染层 UI**：React 19 + Tailwind CSS v4 + Framer Motion 15 + Zustand 5 + Lucide Icons + WebGL 3D 折叠丝绸 Shader
- **安卓端原生客户端（`android/`）**：Kotlin 2.0.21 + Jetpack Compose + Material 3 + Android 系统原生 Chromium WebView（详见 [`CLOUD_SYNC_AND_ANDROID.md`](./CLOUD_SYNC_AND_ANDROID.md)）
- **构建与分发**：零第三方重型打包器，自研 Windows 68KB `.NET 4.x` Liquid Glass 自解压安装器、macOS `.app`/`.dmg`（含 `arm64` 交叉打包）、Android 永久签名 APK 与 GitHub Pages 官方落地页

```text
lucent-browser/
├── src/
│   ├── shared/                 # 主进程/渲染进程共享契约
│   │   ├── version.ts          # 单一应用版本常量（1.3.0）与默认 GitHub 仓库
│   │   ├── types.ts            # 全量数据模型（Tab/Space/Settings/Vault/MCP/Sync/Updater/Graphics）
│   │   └── ipc-channels.ts     # 全量 IPC 通道枚举
│   ├── main/                   # Electron 主进程
│   │   ├── index.ts            # 应用生命周期、无 GPU 早期策略、Chromium 内存参数、托盘、macOS 菜单
│   │   ├── system/             # graphics-capability.ts（无 GPU/虚拟机/云桌面探测与软件降级）
│   │   ├── window/             # WindowRegistry、BrowserManager、MiniWindow（置顶小窗/老板键）、AppIcon
│   │   ├── ipc/                # register-ipc.ts 组合各业务模块的通道注册函数
│   │   ├── ai/                 # Tri-Brain、DeepResearch、DataExtractor、AI Watch、Workflows、GhostWriter、
│   │   │                       # VideoDigest、PageMods、双语翻译+两级 LRU 缓存、SemanticMemory、Autopilot
│   │   ├── tools/              # 16 项超级百宝箱后端（TilePresets/DropShelf/OfflineArchive/MediaController/
│   │   │                       # RssReader/FocusGuard/DevPowerLab/ScreenshotEngine）
│   │   ├── cdp/                # Chromium DevTools Protocol（Network X-Ray、Console、Mock、设备模拟）
│   │   ├── mcp/                # 本地 MCP 服务器（65s keepAlive）、32 工具运行时、增量 @N 快照与 SoM 引擎
│   │   ├── sync/               # cloud-sync.ts（GitHub OAuth/PAT + Mode A E2EE + ETag 304 静默传标签）
│   │   ├── data/               # 书签/历史/下载、原子写入 SessionStore、加密密码库、表单自动填充
│   │   ├── session/            # Session/单空间代理/多账号容器/隐私护盾/广告拦截/站点权限/Chrome 扩展
│   │   ├── settings/           # 配置持久化（API Key 与 MCP Token 经 safeStorage / 本地密钥加密）
│   │   ├── installer/          # 跨平台 Liquid Glass 安装/卸载/自动升级引擎与独立窗口
│   │   └── updater/            # 零 API 限流三通道（Release CDN/Pages latest.json + HTML 兜底）自动更新引擎
│   ├── preload/                # 4 个严格自包含的 .cjs 预加载脚本（禁止拆分共享 chunk）
│   │   ├── chrome-preload.ts   # 主壳 Chrome UI 桥接
│   │   ├── overlay-preload.ts  # 透明浮层 WebContentsView 桥接
│   │   ├── page-preload.ts     # 注入第三方网页（划词、鼠标手势、密码自动填充、GhostWriter）
│   │   └── installer-preload.ts# 安装/卸载向导窗口桥接
│   └── renderer/               # React 19 前端入口（chrome / overlay / installer + ErrorBoundary + motion.ts）
├── android/                    # Android 纯原生 Kotlin/Jetpack Compose 客户端（与桌面端 E2EE 位级互通）
├── website/                    # GitHub Pages 官方落地页（Optical Glass 2.0 静态站点 + Commit Hash 防缓存）
├── mcp/                        # 独立零依赖 MCP stdio 桥接、Ego-Lite CLI 与 Skill 模板
├── scripts/                    # Windows/macOS 打包、C# 自解压壳、PE 图标/ICNS、latest.json 生成脚本
├── assets/icons/               # Concept 03 品牌图标全套资产（PNG 16–1024 / ICO / ICNS）
└── .github/workflows/          # release.yml（四平台发版）、android-ci.yml（安卓单测/构建）、pages.yml（官网）
```

---

## 2. Electron 39 多视图分层与纯净原生 DevTools

[窗口快照模块](../src/main/window/window-snapshot.ts) 按标签顺序遍历一次，同时统计各空间的标签数、休眠数和首个标签。命令面板和标签弹窗只补充当前空间的标签信息。会话持久化独立选择可保存的字段，排除 AI 任务空间。

窗口首次加载时读取完整快照。之后，每个普通窗口在 16 毫秒内合并更新。只有 AI 任务变化时，主进程通过 `ai:tasks-updated` 发送最新任务列表。同期还有窗口变化时，统一通过 `state:updated` 发送含任务列表的完整快照。隐私窗口不接收任务列表。[渲染端订阅](../src/renderer/store/window-updates.ts) 会保留首次读取期间到达的新状态。

[标签生命周期](../src/main/window/tab-lifecycle.ts) 处理加载等待、唤醒、失败回退和休眠候选排序。窗口负责连接 Chromium 视图和合并批量休眠通知。MCP 按指定标签、空间或当前选择查询，列出空间时单次汇总数量，不构建窗口完整快照。

[IPC 入口](../src/main/ipc/register-ipc.ts) 依次注册 13 个业务模块。请求和事件分别通过 `handle` 与 `on` 注册。预览通道 `peek:open` 同时接受两种方式。界面按组件使用的字段订阅状态，收到完整快照后复用字段未变化的列表项。

运行 `node scripts/benchmark-window.cjs` 可测量 20 个空间、500 个模拟标签下的主进程快照耗时和标签表查询次数。耗时不含 IPC 传输和页面渲染。

后台任务使用网页时临时挂载 Chromium 视图。操作仍在执行时保留绘制能力，空闲检查每 2.5 秒触发一次，任务结束后解除不可见视图的挂载并恢复后台节流。页面仍保留 DOM 和导航历史，后续操作可重新挂载。标签唤醒后的内存检查按 150 毫秒合并，30 秒巡检继续兜底。

在项目根目录用 Bash 运行以下命令，可在独立临时配置下测量 Electron 窗口。测试载入 200 个休眠标签，将临时配置的活跃上限设为 12，逐个唤醒 12 个本地 HTTP 页面，在任务进度更新期间采集 90 个帧间隔和主界面渲染进程累计脚本时间。休眠 11 个后台页面后验证再次唤醒，再恢复默认上限并验证连续唤醒后的回收。内存取自 Electron 进程统计，优先使用私有字节，缺失时使用工作集。测试只访问回环地址提供的样例页面，显示器刷新率和系统负载会影响结果。

```bash
pnpm run build
LUCENT_LOAD_BENCH=1 LUCENT_TAB_BENCH=1 pnpm exec electron .
```

每个浏览器窗口由一个 `BaseWindow` 承载，由 [`BrowserManager`](../src/main/window/browser-manager.ts) 统一管理 Z-Order 与像素级 `setBounds`：

```text
Z-Order（从底到顶）
┌────────────────────────────────────────────────────────────────┐
│ 4. overlayView（按需挂载，透明背景，闲置 45 秒自动回收）          │
│    右键菜单 / 命令面板 / Popover / 划词条 / 页内查找 / 密码提示   │
├────────────────────────────────────────────────────────────────┤
│ 3. peekView（按需挂载，Shift+Click 轻窗预览）                     │
├────────────────────────────────────────────────────────────────┤
│ 2. activeTabView（+ 可选 2/3/4 宫格 Multi-Tile 分屏视图）         │
│    圆角 17px，纯净 Chromium 原生 DevTools 直接由对应 webContents  │
│    原生打开与自由停靠/拖拽，不再叠加任何自绘 DevTools 外壳         │
├────────────────────────────────────────────────────────────────┤
│ 1. chromeView（全窗口底壳，始终位于最底层）                       │
│    WebGL 丝绸画布（无 GPU 时切零开销静态光晕）+ TopBar / Rail /   │
│    AI 侧栏 / 零闪烁常驻 OverviewShell / 内置功能页               │
└────────────────────────────────────────────────────────────────┘
```

- **纯净 Chrome 原生 DevTools 架构（`v1.2.3+`）**：彻底删除历史遗留的自定义 `DevToolsPanel` 与独立 `devtoolsView`。所有入口（`F12`、`Ctrl/⌘+Shift+I`、工具栏按钮、右键「检查元素」）统一调用 `wc.openDevTools()` / `wc.inspectElement()`，并通过 `devtools-opened` / `devtools-closed` 事件精确同步顶栏高亮状态。
- **后台隐形截图技巧**：MCP 对后台非活跃 AI 空间执行 `lucent_screenshot` 或 Set-of-Mark 截图时，将该标签视图短暂置于 `chromeView` 下方（Z-Index 0，被不透明主界面遮挡）合成一帧后 `capturePage()`，再立即摘除——全程零闪烁、不抢焦点。
- **Preload 构建铁律**：[`electron.vite.config.ts`](../electron.vite.config.ts) 强制 `out/preload/` 产出且仅产出 4 个完全自包含的 `.cjs` 文件，绝不生成共享 chunk。

---

## 3. 性能、稳定性与无 GPU 极致兼容体系

### 3.1 内存救星（Memory Saver）
1. **Chromium 启动参数优化（[`src/main/index.ts`](../src/main/index.ts)）**：
   - `enable-features=QuickIntensiveWakeUpThrottlingAfterLoading`；
   - `disable-features=BackForwardCache,SpareRendererForSitePerProcess`；
   - `renderer-process-limit=6`、`gpu-program-cache-size-kb=16384`、`disk-cache-size=120MB`、`media-cache-size=40MB`。
2. **LRU 后台标签自动休眠（Hibernation）**：
   - 默认活跃上限 `6`、空闲 `10` 分钟自动休眠；自动保护当前页、分屏页、固定页、播放音频页与 AI 任务页；
   - 跨设备同步/迁移导入的网页标签默认直接以休眠态入库，打开 80+ 标签页也零卡顿。
3. **资源回收**：网页覆盖时 WebGL 自动休眠；`overlayView` 隐藏空闲 45 秒卸载回收；关闭 X-Ray 自动 `detach` CDP。

### 3.2 全栈稳定性加固（`v1.2.3+`）
- **UI 故障隔离**：前端主壳与内置页面包覆全局 React `ErrorBoundary`，单面板异常可一键原地恢复，不拖垮整个浏览器窗口；
- **单标签渲染崩溃恢复**：监听 `render-process-gone`，在崩溃标签页展示友好一键重载卡片，其余标签页不受影响；
- **AI 流式输出 `rAF` 批处理**：将高频 SSE Token 合并至每帧一次状态提交，配合 Zustand 细粒度 Selector，消除长文本流式输出时的掉帧；
- **持久化原子写入**：`SessionStore`、`PasswordVault`、`CloudSyncEngine`、`SettingsStore` 均采用 `write temp → renameSync` 原子写盘，杜绝异常断电导致 JSON 截断。

### 3.3 无 GPU / 虚拟机 / 云桌面自适应引擎（[`graphics-capability.ts`](../src/main/system/graphics-capability.ts)）
- **启动前早期策略（`applyEarlyGraphicsStartupPolicy`）**：在 `app.whenReady()` 之前同步读取 `graphicsMode`（`auto | gpu | software`）或启动参数 `--disable-gpu` / `LUCENT_SOFTWARE_RENDER=1`。若命中 `software`，直接调用 `app.disableHardwareAcceleration()` 彻底关闭 GPU 进程，立省 **120–180 MB 内存** 并消除 SwiftShader 冷启动卡顿。
- **运行时自动探测**：通过 PCI Vendor ID（`0x1414` Microsoft Basic Render / `0x15ad` VMware / `0x80ee` VirtualBox / `0x1b36` QXL / `0x1234` QEMU / `0x1ab8` Parallels / `0x1af4` VirtIO）、适配器正则与 GPU 进程崩溃计数自动切换至软件渲染档位。
- **光学无损降级**：渲染进程向 `<html>` 挂载 `data-graphics-tier="software"`，自动停用 WebGL 实时着色器与 `backdrop-filter` 高耗模糊，切换为高对比度静态多层径向光学背景与清晰实底卡片，保持高级质感的同时零 CPU 飙升。

---

## 4. 三脑 AI Power Suite 与双语翻译两级缓存

核心模块位于 `src/main/ai/`：

- **三脑智能路由（`tri-brain-router.ts`）**：DeepSeek 主力文本/R1 推理 + OpenAI 多模态读图 + Brain 0 本地语义记忆（Ollama / 离线向量）。
- **三级页面内容提取（`page-extractor.ts`）**：主进程 `linkedom + Readability + Turndown` → SPA 可见文本 DOM Walker 兜底 → 视口截屏多模态兜底。
- **8 大 AI 深度能力（`v1.1.0+`）**：
  1. **Deep Research（`deep-research.ts`）**：多源网页自动检索、抓取与结构化研究报告生成；
  2. **Data Extractor（`data-extractor.ts`）**：网页列表/表格自动结构化提取与 CSV/JSON 导出；
  3. **AI Watch（`watch-monitor.ts`）**：定时后台巡检目标网页变更并由 AI 提炼差异摘要；
  4. **Workflows / Macros（`workflow-engine.ts`）**：可视化录制用户网页操作流并一键回放；
  5. **Ghost Writer（`inline-writer.ts`）**：网页任意输入框内联呼出 AI 续写、改写与润色；
  6. **Video Digest（`video-digest.ts`）**：视频/字幕章节化一键摘要与要点提炼；
  7. **Page Vibe-Mods（`page-mods.ts`）**：按自然语言生成持久化 CSS/JS 网页改造补丁（按域名自动生效）；
  8. **Memory Recall（`semantic-memory.ts`）**：离线向量检索历史浏览过的任意网页内容。
- **双引擎免配置双语对照翻译 + 两级缓存（`reader-translate.ts` + `translation-cache.ts`）**：
  - 支持免 API Key 双引擎即时双语对照（可选配置大模型高质量润色）；
  - **L1 内存 DOM 缓存**（当前页再次开关双语对照 0ms 显隐复现）+ **L2 磁盘持久化 LRU 缓存**（跨刷新/重启命中已译段落直接回填，彻底消除重复翻译等待与接口消耗）。

---

## 5. 16 项超级百宝箱（Power Suite · `v1.2.0+`）

位于 `src/main/tools/` 与 `src/main/session/`，全部内生于主进程，零扩展开销：

1. **多图平铺分屏（`tile-presets.ts`）**：支持 2 栏、3 栏、2×2 四宫格多网页实时同屏并可一键保存预设；
2. **单空间独立代理（`session-manager.ts`）**：不同工作空间可绑定不同 HTTP/SOCKS5/PAC 代理规则；
3. **多账号隔离容器（`container-store.ts`）**：按项目/身份隔离 Cookie 与存储，轻松多开同一站点不同账号；
4. **隐私反指纹护盾（`privacy-shield.ts`）**：追踪器拦截、Referrer 收敛与指纹防护；
5. **磁吸中转架（`drop-shelf.ts`）**：跨网页拖拽暂存链接、文本与图片片段，随拖随用；
6. **迷你置顶小窗与老板键（`mini-window.ts`）**：独立悬浮精简浏览小窗 + 全局一键隐藏老板键；
7. **单文件离线归档（`offline-archive.ts`）**：一键打包网页为 MHTML / PDF 离线保存；
8. **媒体倍速与音量增强（`media-controller.ts`）**：突破平台限制的视频倍速（最高 4x）、音量增益与全局画中画；
9. **内置 RSS 阅读器（`rss-reader.ts`）**：聚合订阅与一键送入 AI 摘要；
10. **专注护盾与番茄钟（`focus-guard.ts`）**：分心站点软拦截 + 内置番茄钟计时；
11. **X-Ray API Lab & CDP JSON Mock（`dev-power-lab.ts` + `cdp-manager.ts`）**：实时抓取 HTTP/HTTPS 完整请求头/响应体、构造重放请求、并按 URL 模式注入本地 JSON Mock；
12. **多设备响应式模拟**：预设 iPhone / Pixel / iPad 等视口与 UA 实时切换调试；
13. **高级截屏引擎（`screenshot-engine.ts`）**：可视区、整页长图与区域标注截图；
14. **Raycast 风格命令面板（`Ctrl/⌘+K`）**：全局直达任意功能、标签、书签、计算器与实时汇率换算；
15. **GitHub E2EE 多端云同步（`cloud-sync.ts`，v1.2.4 全面升级）**：详见 [`CLOUD_SYNC_AND_ANDROID.md`](./CLOUD_SYNC_AND_ANDROID.md)；
16. **本地 MCP 32 工具生态（`src/main/mcp/`）**：详见 [`MCP_GUIDE.md`](./MCP_GUIDE.md)。

---

## 6. 加密密码库、跨端云同步与 Web 兼容性基线

- **加密密码库（[`password-vault.ts`](../src/main/data/password-vault.ts)）**：
  - 系统级 `safeStorage`（Windows DPAPI / macOS 规避阻塞的本地安全存储）+ 可选**自定义主密码锁屏**（`scrypt` KEK + AES-256-GCM 封装 32B DEK）；
  - 内置 RFC 6238 TOTP 动态验证码、密码强度体检、CSV 导入导出、夸克/Chromium 一键迁移，以及具备“已填自动抑制重复弹出”机制的液态玻璃表单自动填充浮窗。
- **GitHub E2EE 云同步与安卓端互通（[`cloud-sync.ts`](../src/main/sync/cloud-sync.ts)）**：
  - 使用 `PBKDF2-HMAC-SHA256 (120,000) + AES-256-GCM` 与 Android 原生端位级互通，支持可移植设置同步、设备实时标签快照与基于 `ETag 304` 的零配额静默新建空间传标签。
- **标准 Web 兼容性基线**：
  - 完整保留真实 Chromium User-Agent 与 `Sec-CH-UA` Client Hints 一致性（不做破坏性伪造），确保 Cloudflare Turnstile、Google / GitHub OAuth 弹窗回调与现代 SPA 100% 稳定通过。
