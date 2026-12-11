# Lucent Browser · Optical Glass 2.0 前端设计系统与交互动效规范（v1.3.0）

> 本文档完整沉淀 **Lucent Browser v1.3.0** 已定型的 **Optical Glass 2.0（液态光学玻璃 + 3D 折叠丝绸画布）** 视觉语言、像素级布局几何契约、界面自由拼装工作室（UI Studio）、零闪烁总览容器、无 GPU 光学降级规则、统一动效原语（`motion.ts`）、Ego-Lite 协作 HUD 以及 Android 端单手操控设计规范。后续开发任何新页面、浮层或组件，**必须严格遵循本规范**。

---

## 1. 核心视觉哲学（Design Principles）

1. **全屏活体 3D 折叠丝绸底座（Full-Bleed Living Silk Canvas）**：
   - 窗口底层铺满 `100vw × 100vh` 的 WebGL 3D 丝绸折光着色器（`WebGLFluidBackdrop`），**新标签页、内置功能页、空间总览与全量标签总览全部共享同一活体丝绸背景**（禁止在总览页使用生硬纯色）；
   - 外部网页遮挡时自动降频休眠；无 GPU / 软件渲染模式下自动切换为高对比度多层静态径向光学背景，零闪烁、零风扇狂转。
2. **极简克制、拒绝框框堆砌 + 自由拼装（Minimalist by Default, Modular by Choice）**：
   - 默认采用**方案 A：单行弹性液态玻璃顶栏**，保证最大网页视野与通透呼吸感；所有高级能力零删减，收纳于 `···` 菜单、`Ctrl/⌘+K` 命令面板、PowerHub 与按需悬浮窗；
   - 用户可随时打开 **UI Studio（`Ctrl/⌘ + Shift + U`）** 在单行、双行、左侧垂直栏之间实时切换并自由开关/拖拽排序工具栏控件。
3. **统一光学语言，拒绝廉价原生控件**：
   - 严禁露出原生 `<select>`、灰色系统右键菜单或割裂样式；所有选择器、菜单与浮窗均采用 `GlassDropdown` 与透明 `overlayView` 液态玻璃组件；
   - **例外铁律（开发者工具）**：遵循用户最终决策，浏览器开发者工具**只保留纯净 Chrome 原生 DevTools**（不自绘、不包壳），由 Chromium 原生渲染与拖动停靠。
4. **品牌视觉徽标**：
   - 定型为 **Concept 03：Dichroic Sculpture（3D 异形双色光学折光雕塑）**，全套资产位于 [`assets/icons/`](../assets/icons/)（`16–1024px PNG`、`lucent.ico`、10-chunk `lucent.icns` 及 Android `mipmap-*`），前端矢量/光感组件为 [`LucentMark.tsx`](../src/renderer/components/LucentMark.tsx)。

---

## 2. 像素级空间布局契约（Layout Geometry Contract）

> **铁律**：主进程 [`browser-manager.ts`](../src/main/window/browser-manager.ts) 计算 `WebContentsView.setBounds()` 的像素常量，必须与 [`chrome-main.tsx`](../src/renderer/chrome-main.tsx)、[`TopBar.tsx`](../src/renderer/chrome/TopBar.tsx)、[`VerticalTabRail.tsx`](../src/renderer/chrome/VerticalTabRail.tsx) 的 CSS 尺寸 **1:1 严格对齐**。

| 布局常量 | 像素值 | 说明与对应代码位置 |
| :--- | :---: | :--- |
| 单行顶栏骨架（默认 · Proposal A） | `56px` | `TOP_SINGLE_HEADER_HEIGHT`（38px 悬浮胶囊 + 上下各 9px 留白） |
| 双行顶栏骨架（Proposal C） | `84px` | `TOP_DUAL_HEADER_HEIGHT`（上层标签带 36px + 间隙 6px + 下层地址带 32px） |
| 左侧垂直栏骨架顶栏（Proposal B） | `54px` | `VERTICAL_LAYOUT_HEADER_HEIGHT` + 左侧 `VerticalTabRail` |
| 书签栏附加高度（`Ctrl/⌘+Shift+B`） | `+32px` | `BOOKMARKS_BAR_HEIGHT`（26px 细丝书签带 + 6px 间距） |
| macOS 红绿灯安全避让区 | `pl-[76px]` | `window.lucent.platform === 'darwin'` 时顶栏与 `OverviewShell` 左侧自动留白，隐藏 Windows 三键 |
| 窗口外部呼吸边距 | `12px` | `FRAME_GAP` / 根容器 `pb-[12px] pr-[12px]`（顶栏模式含 `pl-[12px]`） |
| 左侧垂直栏（展开 / 收起） | `240px` / `68px` | `LEFT_RAIL_EXPANDED`（12+216+12） / `LEFT_RAIL_COLLAPSED`（12+44+12） |
| 网页视口圆角 | 外框 `18px` / 内嵌 `17px` | `<main className="rounded-[18px]">` + `view.setBorderRadius(17)` |
| 多栏 / 宫格分屏拖拽分隔条 | `10px` | `SPLIT_DIVIDER_GAP`，支持 2 栏/3 栏/4 宫格与 `rAF` 实时跟手缩放 |
| Shift+Click 轻窗预览（Peek）顶条 | `44px` | `PEEK_HEADER_HEIGHT`，居中浮窗占视口 `78% × 84%` |
| 右侧 AI 悬浮侧栏 | `330px–680px`（默认 `396px`） | `sidebarWidth` + `ml-[12px]` + `rounded-[22px]` |
| Chromium 原生 DevTools | 由 Chromium 原生接管 | `v1.2.3+` 已移除自定义 `DevToolsPanel` 与 `DEVTOOLS_HEADER_HEIGHT`，不再由外层硬编码扣除高度 |
| 零闪烁总览容器（`OverviewShell`） | 全窗口覆层 + 顶栏胶囊常驻 | `Alt+S`（空间）与 `Ctrl/⌘+Shift+A`（全部标签，默认当前空间）共享常驻外壳，切换零闪屏且透出 3D 丝绸背景 |
| 内置功能页玻璃板 | `20px` 圆角 | `lucent://settings` / `history` / `bookmarks` / `downloads` / `passwords` / `extensions` / `powerhub` |
| 新标签页 `lucent://newtab` | 无外框全屏透出 | 直接浮于 `WebGLFluidBackdrop` 之上，底部挂载磁吸放大 `LiquidDock` |

---

## 3. 界面自由拼装工作室（UI Studio · `Ctrl/⌘ + Shift + U`）

定义于 [`types.ts`](../src/shared/types.ts)（`UiCustomizationSettings`）与 [`UiStudioView.tsx`](../src/renderer/overlay/UiStudioView.tsx)，且布局配置支持通过 GitHub E2EE 云同步跨电脑漫游：

- **三大骨架模式（`headerMode`）**：`single`（单行弹性，默认）、`dual`（双行通栏）、`vertical`（左侧垂直分组标签栏 + 极简顶控条）。
- **材质与形态（`<html data-surface-style / data-corner-style>` + `--lucent-glass-alpha`）**：
  - 表面材质：`liquid-glass`（全折射液态玻璃） / `matte`（极简雾面静谧底）；
  - 圆角形态：`pill`（全胶囊流线） / `soft`（柔和微圆角 `8–12px`）；
  - 玻璃不透明度：`45%–95%` 实时滑杆（默认 `68%`）。
- **模块自由显隐与排序**：右上工具栏（`toolbarItems`）、地址栏内嵌控件（`omniboxControls`）、标签密度与 8 色分组令牌均可所见即所得定制。

---

## 4. 四套丝绸主题、语义令牌与无 GPU 光学降级

### 4.1 四套动态丝绸主题（[`themes.ts`](../src/renderer/styles/themes.ts)）

| ThemeId | 中文名 | 明暗模式 | 视觉调性 |
| :--- | :--- | :---: | :--- |
| `alabaster`（默认） | 极境湖光 | `light` | Tahoe 湖蓝、冰川青与晨曦香槟珠光波浪 + 亮白液态玻璃 |
| `graphite` | 液态曜石 | `dark` | visionOS 曜石暗黑、午夜蓝灰与拉丝香槟钛高光 + 烟熏暗玻璃 |
| `mist` | 霞光冰川 | `light` | 暮光丁香紫、玫瑰石英与暖杏霞光 + 柔粉白玻璃 |
| `sage` | 松烟流玉 | `light` | 深翠松烟、青玉雾气与晨光暖金 + 象牙白玻璃 |

### 4.2 语义变量与 8 色高对比度分组令牌
- **严禁硬编码色值**：统一消费 `--bg-glass` / `--bg-surface` / `--bg-glass-strong` / `--border` / `--specular` / `--text-primary` / `--text-secondary` / `--accent` / `--irid-1..4`。
- **8 色标签分组统一对比度（[`group-colors.ts`](../src/renderer/styles/group-colors.ts)）**：顶部标签条、左侧垂直栏、TabDeck 卡片与 Android 端分组胶囊共用同一套高对比度语义配色，确保深浅主题下分组标题与计数清晰锐利。

### 4.3 无 GPU 光学降级铁律（`:root[data-graphics-tier="software"]`）
在 [`globals.css`](../src/renderer/styles/globals.css) 中定义软件渲染档位覆盖规则：
- 关闭大面积实景模糊与无限帧动画，提升玻璃底色不透明度并保留高光描边（`--specular`），视觉依然高级锐利而不耗 CPU；
- **LightningCSS 避坑铁律**：在软件降级选择器中取消模糊时，**只写标准属性 `backdrop-filter: none !important`**，**严禁**同时手写 `-webkit-backdrop-filter: none !important`，否则 Tailwind v4 的 LightningCSS 压缩器会误删标准属性导致降级失效。

---

## 5. 统一动效物理原语（[`src/renderer/styles/motion.ts`](../src/renderer/styles/motion.ts)）

全应用（面板、胶囊、浮层、OverviewShell、AI 抽屉）统一引用以下 Apple / visionOS 物理曲线，锁死 60–120fps 一致手感：

| 常量名 | 参数值 | 适用组件 |
| :--- | :--- | :--- |
| `EASE_APPLE_OUT` | `[0.22, 1, 0.36, 1]` | 通用进场缓动、左侧栏分组手风琴 |
| `EASE_APPLE_IN_OUT` | `[0.32, 0.72, 0, 1]` | 状态切换与平滑位移 |
| `SPRING_PILL` | `stiffness: 520, damping: 38, mass: 0.72` | 激活标签/胶囊共享滑动（`layoutId`） |
| `SPRING_PANEL` | `stiffness: 430, damping: 36, mass: 0.76` | AI 悬浮侧栏、OverviewShell、大面板 |
| `SPRING_POPOVER` | `stiffness: 500, damping: 34, mass: 0.68` | 右键菜单、命令面板、悬浮 Popover |
| `TRANSITION_STAGE` / `TRANSITION_FAST` | `0.20s` / `0.16s` + `EASE_APPLE_OUT` | 页面路由与轻量渐显切换 |

- **左侧栏分组手风琴铁律（[`VerticalTabRail.tsx`](../src/renderer/chrome/VerticalTabRail.tsx)）**：严禁对子标签行加 `framer-motion layout`；统一使用 CSS `grid-template-rows: 0fr ↔ 1fr` + `EASE_APPLE_OUT` + Zustand **0ms 乐观折叠更新** + `React.memo` 隔离重渲染。
- **拖拽调宽 60fps 铁律（AI 侧栏 / 多栏分屏）**：`setPointerCapture` + `requestAnimationFrame` 合并高频指针事件，通过 `window.lucent.resizeLayoutLive(...)` 实时同步底层 `WebContentsView` bounds，松手再写盘。

---

## 6. Ego-Lite 协作 HUD 与 Android 端单手视觉规范

- **Ego-Lite AI 接管 HUD（Closed Shadow DOM `#__lucent_agent_hud__`）**：
  - AI 操控态：钴蓝流光边框 + 透明防误触层 + 实时平滑移动 AI 虚拟光标与动作胶囊 + 底部可拖拽暗色玻璃控制条（`接管` / `终止任务`）；
  - 用户接管态：解除锁层、柔和常亮边缘光、底部切换为 `你正在控制` + `交还给 Agent` + `终止任务`。
- **Android 原生端视觉规范（[`android/.../ui/Theme.kt`](../android/app/src/main/java/com/lucent/browser/ui/Theme.kt)）**：
  - 完整继承桌面端 4 套丝绸主题色盘与 8 色分组令牌；
  - 遵循大屏手机单手人体工学：采用**底部悬浮光学玻璃操控坞（Bottom Dock）**承载地址胶囊、AI 抽屉、分组卡片标签抽屉、云同步中心与设置菜单，Edge-to-Edge 全屏透出网页内容。

---

## 7. 后续功能扩展标准配方

1. **新增内置页面（`lucent://*`）**：在 `browser-manager.ts` 的 `getInternalTitle(url)` 注册标题 → 在 `src/renderer/pages/` 创建透明底组件 → 在 `chrome-main.tsx` 的 `renderInternalPage(url)` 注册路由（支持 `#anchor` 深链）。
2. **新增覆盖第三方网页的浮层**：模态菜单/Popover 调用 `positionFullOverlay()` 铺满透明 `overlayView` 并在 `src/renderer/overlay/` 渲染；非模态条（划词、页内查找、密码横幅）由主进程按精确矩形调用 `overlayView.setBounds()`，绝不遮挡网页滚动。
3. **新增持久化数据与 IPC**：主进程落盘必须使用临时文件 + 原子重命名（敏感字段经 `safeStorage` 或 AES-256-GCM 加密）；类型入 `src/shared/types.ts`，通道入 `src/shared/ipc-channels.ts`，注册于 `register-ipc.ts`，同步暴露于 `chrome-preload.ts` 与 `env.d.ts`。
