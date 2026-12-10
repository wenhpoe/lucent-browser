# Lucent Browser · 前端设计系统与交互动效规范（v1.0.0）

> 本文档完整沉淀 **Lucent Browser v1.0.0** 已定型的 **Liquid Glass / visionOS 悬浮液态玻璃** 视觉语言、像素级布局几何契约、界面自由拼装工作室（UI Studio）、WebGL 动态光影画布、高频动效物理参数与后续扩展的标准接入规范。后续开发任何新页面、浮层或 AI 能力，**必须严格遵循本规范**。

---

## 1. 核心视觉哲学（Design Principles）

1. **全屏活体光影底座（Full-Bleed Living Canvas）**：
   - 整个窗口底层铺满 100vw × 100vh 的 60fps WebGL 3D 丝绸折光着色器（`WebGLFluidBackdrop`），且在被网页完全遮挡时自动降频休眠，兼顾视觉质感与低 GPU/内存开销。
   - 所有浏览器 UI（顶栏胶囊、标签条、左侧垂直栏、AI 侧边栏、内部页面、命令面板、安装向导）均以半透明液态玻璃浮岛悬浮于画布之上，通过 `backdrop-filter: blur(...) saturate(...)` 真实折射光影。
2. **极简克制 + 自由拼装（Minimalist by Default, Modular by Choice）**：
   - 默认采用**单行弹性液态玻璃骨架（Proposal A）**：极简透明感与最大网页视野；需要高密度多标签或传统双栏习惯时，用户可通过 **界面自由拼装工作室（`Ctrl/⌘ + Shift + U`）** 所见即所得地自由组合骨架、工具栏模块、地址栏控件、材质风格与圆角。
   - **上下文显隐原则**：
     - 弹性地址栏在 `lucent://newtab` 隐藏（避免与居中搜索胶囊重复），打开外部网页或聚焦时弹簧滑入；
     - `X-Ray` 按钮仅在外部网页出现；
     - 顶部新版本呼吸胶囊仅在检测到 GitHub Release 新版或下载就绪时浮现；
     - AI 侧边栏与原生内嵌 DevTools 默认收起。
3. **统一光学语言，拒绝廉价原生控件**：
   - 严禁使用浏览器原生 `<select>`、`<input type="checkbox">` 或系统灰色右键菜单 `Menu.popup()`；统一使用 `GlassDropdown`、胶囊切换控件与透明 `overlayView` 液态玻璃浮层。
   - 品牌徽标采用 **3D 异形双色光学折光雕塑（Concept 03）**，源文件位于 [`assets/icons/`](../assets/icons/)（含 `16–1024px PNG`、多尺寸 `lucent.ico`、10-chunk 原生苹果 `lucent.icns`），内置组件为 [`LucentMark.tsx`](../src/renderer/components/LucentMark.tsx)。

---

## 2. 像素级空间布局契约（Layout Geometry Contract）

> **铁律**：主进程 [`browser-manager.ts`](../src/main/window/browser-manager.ts) 计算 `WebContentsView.setBounds()` 的像素常量，必须与 [`chrome-main.tsx`](../src/renderer/chrome-main.tsx)、[`TopBar.tsx`](../src/renderer/chrome/TopBar.tsx)、[`VerticalTabRail.tsx`](../src/renderer/chrome/VerticalTabRail.tsx) 的 CSS 尺寸 **1:1 严格对齐**。

| 布局常量 | 像素值 | 说明与对应代码位置 |
| :--- | :---: | :--- |
| 单行顶栏骨架（默认 · Proposal A） | `56px` | `TOP_SINGLE_HEADER_HEIGHT`（38px 悬浮胶囊 + 上下各 9px 留白） |
| 双行顶栏骨架（Proposal C） | `84px` | `TOP_DUAL_HEADER_HEIGHT`（上层标签带 36px + 间隙 6px + 下层地址带 32px） |
| 左侧垂直栏骨架顶栏（Proposal B） | `54px` | `VERTICAL_LAYOUT_HEADER_HEIGHT` + 左侧 `VerticalTabRail` |
| 书签栏附加高度（`Ctrl/⌘+Shift+B`） | `+32px` | `BOOKMARKS_BAR_HEIGHT`（26px 细丝书签带 + 6px 间距） |
| macOS 红绿灯安全避让区 | `pl-[76px]` | `window.lucent.platform === 'darwin'` 时顶栏左侧自动留白，隐藏 Windows 三键 |
| 窗口外部呼吸边距 | `12px` | `FRAME_GAP` / 根容器 `pb-[12px] pr-[12px]`（顶栏模式含 `pl-[12px]`） |
| 左侧垂直栏（展开 / 收起） | `240px` / `68px` | `LEFT_RAIL_EXPANDED`（12+216+12） / `LEFT_RAIL_COLLAPSED`（12+44+12） |
| 网页视口圆角 | 外框 `18px` / 内嵌 `17px` | `<main className="rounded-[18px]">` + `view.setBorderRadius(17)` |
| 双栏分屏拖拽分隔条 | `10px` | `SPLIT_DIVIDER_GAP`，支持 `0.28–0.72` 比例 `rAF` 实时跟手缩放 |
| Shift+Click 轻窗预览（Peek）顶条 | `44px` | `PEEK_HEADER_HEIGHT`，居中浮窗占视口 `78% × 84%` |
| 右侧 AI 悬浮侧栏 | `330px–680px`（默认 `396px`） | `sidebarWidth` + `ml-[12px]` + `rounded-[22px]` |
| 原生内嵌 Chromium DevTools 顶条 | `36px` | `DEVTOOLS_HEADER_HEIGHT`，支持右侧停靠（`320–780px`，默认 `472px`）或底部停靠（`200–580px`，默认 `300px`），**指针捕获 + `rAF` 60fps 实时无卡顿拖拽缩放** |
| 内置功能页玻璃板 | `20px` 圆角 | `lucent://settings` / `history` / `bookmarks` / `downloads` / `passwords` / `extensions` |
| 新标签页 `lucent://newtab` | 无外框全屏透出 | 直接浮于 `WebGLFluidBackdrop` 之上，底部挂载 `LiquidDock` |

---

## 3. 界面自由拼装工作室（UI Studio · `Ctrl/⌘ + Shift + U`）

定义于 [`types.ts`](../src/shared/types.ts)（`UiCustomizationSettings` / `BUILTIN_UI_PRESETS`）与 [`UiStudioView.tsx`](../src/renderer/overlay/UiStudioView.tsx)，支持实时生效并可保存多套个人自定义预设：

- **三大骨架模式（`headerMode`）**：
  - `single`（单行弹性液态玻璃，默认）
  - `dual`（双行经典通栏玻璃带）
  - `vertical`（左侧垂直分组标签栏 + 顶部极简控制条）
- **材质与形态（挂载于 `<html data-surface-style / data-corner-style>` 与 `--lucent-glass-alpha`）**：
  - 表面材质：`liquid-glass`（全折射液态玻璃） / `matte`（极简雾面静谧底）
  - 圆角形态：`pill`（全胶囊流线圆角） / `soft`（柔和微圆角 `8–12px`）
  - 玻璃不透明度：`45%–95%` 实时滑杆（默认 `68%`）
- **模块自由显隐与排序**：
  - 右上工具栏（`toolbarItems`）：AI、书签、下载、性能内存、开发者工具、外观主题、界面拼装工作室等可自由开关与拖动排序；
  - 地址栏内嵌控件（`omniboxControls`）：去广告护盾、密码库钥匙、收藏星标、缩放徽标、翻译/阅读器等独立开关；
  - 标签密度（`compact` / `comfortable`）与分组色彩风格。

---

## 4. WebGL 动态主题与语义 CSS 令牌

四套主题定义在 [`themes.ts`](../src/renderer/styles/themes.ts) 与 [`WebGLFluidBackdrop.tsx`](../src/renderer/components/WebGLFluidBackdrop.tsx)，切换时着色器 `uniform` 通过 `lerp` 实时液态过渡：

| ThemeId | 中文名 | 明暗模式 | 视觉调性 |
| :--- | :--- | :---: | :--- |
| `alabaster`（默认） | 极境湖光 | `light` | Tahoe 湖蓝、冰川青与晨曦香槟珠光波浪 + 亮白液态玻璃 |
| `graphite` | 液态曜石 | `dark` | visionOS 曜石暗黑、午夜蓝灰与拉丝香槟钛高光 + 烟熏暗玻璃 |
| `mist` | 霞光冰川 | `light` | 暮光丁香紫、玫瑰石英与暖杏霞光 + 柔粉白玻璃 |
| `sage` | 松烟流玉 | `light` | 深翠松烟、青玉雾气与晨光暖金 + 象牙白玻璃 |

### 核心语义变量（严禁组件内硬编码色值）
- **玻璃底色**：`--bg-glass`、`--bg-surface`、`--bg-surface-solid`、`--bg-glass-strong`、`--bg-glass-tile`、`--bg-active`、`--bg-subtle`、`--bg-hover`
- **光学边界**：`--border`、`--border-strong`、`--border-hairline`、`--specular`、`--specular-soft`、`--glass-divider`
- **文字层级**：`--hero-text` / `--hero-text-sub`（配合 `.hero-legibility`）、`--text-primary` / `--text-secondary` / `--text-muted`
- **强调与流光**：`--accent` / `--accent-fg`、`--tint` / `--tint-soft` / `--tint-border`、`--irid-1` ~ `--irid-4`
- **8 色标签分组令牌**：定义在 [`group-colors.ts`](../src/renderer/styles/group-colors.ts)，顶部横向标签条与左侧垂直标签栏共用同一套对比度标准，确保深浅主题下分组名与图标均清晰锐利。

### 光学材质工具类（[`globals.css`](../src/renderer/styles/globals.css)）
- `.lucent-glass-vessel` / `.liquid-glass-pill`：悬浮顶栏胶囊与居中搜索胶囊
- `.liquid-glass-sheet`：右侧 AI 浮窗、左侧垂直栏、内置大页面面板
- `.liquid-glass-strong`：命令面板、悬浮菜单、Popover、Toast（高不透明度保证可读性）
- `.liquid-glass-dock` + `.liquid-glass-tile`：新标签页底部 macOS 磁吸放大 Dock
- `.lucent-iridescent-ring` / `.lucent-iridescent-subtle`：GPU `@property --lucent-angle` 旋转流光边框
- `.lucent-cta`：带悬停斜向光束扫过效果的主操作按钮

---

## 5. 动效规范与性能优化守则

1. **高频弹簧物理参数**：
   - 激活胶囊 / 选中行（`layoutId` 共享滑动）：`{ type: 'spring', stiffness: 480–540, damping: 34–38, mass: 0.78 }`
   - 面板进出场（AI 浮窗、Popover、Spaces 总览）：`{ type: 'spring', stiffness: 380–420, damping: 32–34 }`
   - 底部 Dock 磁吸放大：`useMotionValue` + `useTransform([-120, 0, 120] -> [42, 58, 42])` + `useSpring`
2. **左侧栏分组手风琴丝滑展开规范（[`VerticalTabRail.tsx`](../src/renderer/chrome/VerticalTabRail.tsx)）**：
   - 禁用每行子标签上的 `framer-motion layout`（多标签时易触发全树重排抖动）；
   - 改用原生合成器友好的 **CSS `grid-template-rows: 0fr ↔ 1fr`** 配合 `cubic-bezier(0.22, 1, 0.36, 1)`，并根据组内标签数量动态微调时长；
   - 点击分组折叠/展开时在 Zustand 中执行 **0ms 乐观更新**（`toggleTabGroupCollapsedOptimistic`），无需等待主进程 IPC 往返；
   - 单个标签行与分组块使用 `React.memo` 隔离重渲染，并采用单一弹簧旋转箭头 + 左侧强调轨绘制动效。
3. **拖拽调宽 60fps 零卡顿规范（DevTools / AI 侧栏 / 双栏分屏）**：
   - 使用 `setPointerCapture` + `requestAnimationFrame` 合并指针事件，拖动过程中通过高频单向 IPC `window.lucent.resizeLayoutLive(...)` 直接调整原生 `WebContentsView` bounds 并同步 DOM 样式，松手后再持久化最终尺寸。

---

## 6. 后续功能扩展标准配方

### 6.1 新增内置页面（`lucent://*`）
1. 在 `src/main/window/browser-manager.ts` 的 `getInternalTitle(url)` 注册页面标题（所有 `lucent://` 协议页自动隐藏原生网页 `WebContentsView`）。
2. 在 `src/renderer/pages/` 新建组件，根容器保持透明直接承接外层 `rounded-[20px] liquid-glass-sheet`。
3. 在 `src/renderer/chrome-main.tsx` 的 `renderInternalPage(url)` 注册路由分支（支持 `#section` / query 深链，如 `lucent://settings#updates`）。

### 6.2 新增可覆盖第三方网页的浮层与菜单（突破 Electron Z-Order 限制）
- **模态菜单 / Popover**（右键菜单、`···` 主菜单、书签/下载/历史/性能/密码/媒体/站点信息浮窗、命令面板、UI Studio）：主进程调用 `positionFullOverlay()` 铺满透明 `overlayView`，在 [`OverlayPopovers.tsx`](../src/renderer/overlay/OverlayPopovers.tsx) 及拆分视图（`ChromeNativeOverlayViews.tsx`、`PasswordOverlayViews.tsx`、`TabOverlayViews.tsx`、`UiStudioView.tsx`）中渲染。
- **非模态悬浮条**（网页划词浮层、`Ctrl+F` 页内查找、密码保存横幅、权限请求浮窗）：主进程按精确矩形常量调用 `overlayView.setBounds()`，不阻断底层网页滚动与点击。

### 6.3 新增持久化存储与 IPC
1. 数据存储放在 `src/main/data/` 或 `src/main/settings/`（落盘于 `app.getPath('userData')`，敏感密钥与密码必须经系统 `safeStorage` 或 AES-256-GCM 加密）。
2. 共享类型写入 [`src/shared/types.ts`](../src/shared/types.ts)，通道常量写入 [`src/shared/ipc-channels.ts`](../src/shared/ipc-channels.ts)。
3. 主进程在 [`src/main/ipc/register-ipc.ts`](../src/main/ipc/register-ipc.ts) 注册 `ipcMain.handle/on`，并在 [`src/preload/chrome-preload.ts`](../src/preload/chrome-preload.ts) 暴露强类型 API（同步更新 `src/renderer/env.d.ts`）。
