# Lucent Browser · 前端设计系统与架构沉淀指南

> 本文档完整沉淀 **Lucent** 已定型的 **macOS 26 Liquid Glass / visionOS 悬浮液态玻璃** 视觉语言、像素级布局几何契约、WebGL 动态画布、动效规范与后续（Phase 2–4）新增功能的标准接入方式。后续开发任何新页面、新浮层或新 AI 能力，**必须严格遵循本规范**以保持一致的高级质感。

---

## 1. 核心视觉哲学（Design Principles）

1. **全屏活体光影底座（Full-Bleed Living Canvas）**：
   - 整个窗口底层永远铺满一块 100vw × 100vh 的 60fps WebGL 3D 丝绸折光着色器（`WebGLFluidBackdrop`），不出现呆板的纯色死背景。
   - 所有浏览器 UI（顶栏胶囊、标签、左侧栏、AI 助手、内部页面、命令面板）均作为**半透明液态玻璃浮岛**悬浮在光影画布之上，利用 `backdrop-filter: blur(...) saturate(...)` 真实折射底层的动态光影。
2. **脱离边框、极致克制（Detached & Decluttered）**：
   - 禁止堆叠双层厚重工具栏，禁止在新标签页堆放开发者状态条、路线图卡片或丑陋字母方块。
   - **上下文显隐原则**：
     - 地址栏胶囊在 `lucent://newtab` 隐藏（避免与居中搜索胶囊重复），进入外部网页或内置管理页时弹簧滑入；
     - `X-Ray` 按钮仅在外部网页时出现；
     - AI 侧边栏默认收起，保证首屏极致留白与沉浸感。
3. **禁止廉价原生控件与赛博霓虹**：
   - 严禁使用浏览器原生 `<select>` 和 `<input type="checkbox">`；统一使用 `GlassDropdown` 和定制胶囊勾选控件。
   - 严禁使用厚重高饱和霓虹外发光；仅在聚焦输入框、AI 提问/思考态以及悬浮命令面板使用 1.5px 极细旋转流光边框（`.lucent-iridescent-ring` / `.lucent-iridescent-subtle`）。

---

## 2. 像素级空间布局契约（Layout Geometry Contract）

> **铁律**：主进程 [browser-manager.ts](../src/main/window/browser-manager.ts) 计算 `WebContentsView.setBounds()` 的像素常量，必须与前端 [chrome-main.tsx](../src/renderer/chrome-main.tsx)、[TopBar.tsx](../src/renderer/chrome/TopBar.tsx)、[VerticalTabRail.tsx](../src/renderer/chrome/VerticalTabRail.tsx) 的 CSS 尺寸**严格 1:1 对齐**。

| 布局常量 | 像素值 | 对应主进程与 CSS 位置 |
| :--- | :---: | :--- |
| 顶部悬浮胶囊区高度 | `58px` | `TOP_LAYOUT_HEADER_HEIGHT` / `VERTICAL_LAYOUT_HEADER_HEIGHT` / `TopBar` (`h-[58px]`) |
| 外部边缘呼吸留白 | `12px` | `FRAME_GAP` / 根容器 `pb-[12px] pr-[12px]`（顶部模式下含 `pl-[12px]`） |
| 左侧垂直栏（展开） | `240px` | `LEFT_RAIL_EXPANDED`（左 12px + 玻璃板 216px + 间隙 12px） |
| 左侧垂直栏（收起） | `68px` | `LEFT_RAIL_COLLAPSED`（左 12px + 图标条 44px + 间隙 12px） |
| 网页视口圆角 | 外框 `18px` / 内嵌 `17px` | `<main className="rounded-[18px]">` + `view.setBorderRadius(17)`（内缩 1px 避开 1px 边框） |
| 右侧 AI 悬浮玻璃页 | `330px–680px`（默认 `396px`） | `sidebarWidth` + `ml-[12px]` + `rounded-[22px]` |
| 内置开发者工具（右侧停靠） | `320px–780px`（默认 `472px`） | `devtoolsWidth` + `ml-[12px]` + `rounded-[22px]`（位于视口与 AI 侧栏之间） |
| 内置开发者工具（底部停靠） | `200px–580px`（默认 `300px`） | `devtoolsHeight` + `mt-[12px]` + `rounded-[20px]`（位于居中列 `<main>` 下方） |
| 内置功能页玻璃板 | `20px` 圆角 | `lucent://settings` / `history` / `bookmarks` / `downloads` / 后续 `research` / `canvas` |
| 新标签页 `lucent://newtab` | **无外框全屏透出** | 直接悬浮在 `WebGLFluidBackdrop` 之上，不套卡片盒子 |

### 双布局模式切换
- **`layoutMode = 'top'`（默认）**：左侧为导航胶囊 + 横向悬浮标签胶囊条，网页横向视野最大。
- **`layoutMode = 'vertical'`**：顶部仅留极简导航/地址/AI 胶囊，左侧挂载 `VerticalTabRail`（支持 `240px` 展开与 `68px` 极简图标态切换）。

---

## 3. WebGL 动态艺术主题与语义 CSS 令牌

四套主题定义在 [themes.ts](../src/renderer/styles/themes.ts) 与 [WebGLFluidBackdrop.tsx](../src/renderer/components/WebGLFluidBackdrop.tsx) 中，切换主题时着色器 `uniform` 会通过 `lerp` 平滑液态渐变，无需刷新页面：

| ThemeId | 中文名 | 明暗模式 | 艺术调性 |
| :--- | :--- | :---: | :--- |
| `alabaster`（默认） | 极境湖光 | `light` | Tahoe 湖蓝、冰川青与晨曦香槟珠光波浪 + 亮白液态玻璃 |
| `graphite` | 液态曜石 | `dark` | visionOS 曜石暗黑、午夜蓝灰与拉丝香槟钛高光 + 烟熏暗玻璃 |
| `mist` | 霞光冰川 | `light` | 暮光丁香紫、玫瑰石英与暖杏霞光 + 柔粉白玻璃 |
| `sage` | 松烟流玉 | `light` | 深翠松烟、青玉雾气与晨光暖金 + 象牙白玻璃 |

### 核心语义变量（全组件禁止写死颜色）
- 玻璃底色：`--bg-glass`（胶囊）、`--bg-surface`（大面板）、`--bg-glass-strong`（高优先级浮层）、`--bg-glass-tile`（Dock 磁贴）、`--bg-active`（激活胶囊）、`--bg-subtle`（轻底色）、`--bg-hover`（悬停态）
- 光学边界：`--border`（亮玻璃外缘）、`--border-strong`（强外缘）、`--border-hairline`（面板内部分割细线）、`--specular` / `--specular-soft`（顶缘与侧缘镜面高光）
- 文字层级：`--hero-text` / `--hero-text-sub`（直接浮在 WebGL 背景上的文字，配合 `.hero-legibility`）、`--text-primary` / `--text-secondary` / `--text-muted`（玻璃面板内文字）
- 强调与流光：`--accent` / `--accent-fg`（主操作按钮）、`--tint` / `--tint-soft` / `--tint-border`（功能激活态如 X-Ray / 视觉）、`--irid-1` ~ `--irid-4`（Apple 风格旋转流光四色）

### 光学材质工具类（定义在 [globals.css](../src/renderer/styles/globals.css)）
- `.liquid-glass-pill`：顶栏胶囊、居中搜索胶囊（`blur(36px) saturate(210%)` + 顶/底双面高光）
- `.liquid-glass-sheet`：右侧 AI 浮窗、左侧垂直栏、内置大页面（`blur(44px)` + 顶部 165° 倾斜折射高光）
- `.liquid-glass-strong`：命令面板、控制中心、下拉菜单、Toast（高不透明度保证文字绝对清晰）
- `.liquid-glass-dock` + `.liquid-glass-tile`：底部 macOS 磁吸放大 Dock 与磁贴
- `.lucent-iridescent-ring` / `.lucent-iridescent-subtle`：GPU `@property --lucent-angle` 旋转流光细边框
- `.lucent-cta`：带悬停斜向光束扫过效果的主按钮

---

## 4. 动效规范与可复用基础组件

统一采用 `framer-motion` 物理弹簧，避免僵硬线性过渡：
- **高频微交互（标签、胶囊、命令选中行）**：`{ type: 'spring', stiffness: 460–540, damping: 32–38 }`，配合 `layoutId` 做共享元素滑动。
- **面板滑入（AI 浮窗、控制中心、弹窗）**：`{ type: 'spring', stiffness: 380–420, damping: 32–34 }`。
- **底部 Dock 磁吸放大**：`useMotionValue` + `useTransform([-120, 0, 120] -> [42, 58, 42])` + `useSpring`。

### 现有可复用视觉原语（`src/renderer/components/`）
- [WebGLFluidBackdrop.tsx](../src/renderer/components/WebGLFluidBackdrop.tsx)：全屏 60fps 3D 丝绸折光着色器底座。
- [LiquidDock.tsx](../src/renderer/components/LiquidDock.tsx)：底部 macOS 磁吸放大液态玻璃 Dock。
- [LucentMark.tsx](../src/renderer/components/LucentMark.tsx)：多面光学棱镜动态徽标（支持 `thinking` 旋转呼吸态）。
- [GlassCard.tsx](../src/renderer/components/GlassCard.tsx)：带鼠标跟随玻璃镜面高光与悬停微抬的卡片（支持 `iridescent` 流光边）。
- [GlassDropdown.tsx](../src/renderer/components/GlassDropdown.tsx)：磨砂玻璃弹簧下拉选择器（支持 `hint` 和 `badge`）。

---

## 5. 后续功能扩展标准配方（Phase 2–4 指南）

### 5.1 新增内置页面（如 `lucent://research`、`lucent://canvas`、`lucent://memory`）
1. 在 `src/main/window/browser-manager.ts` 的 `getInternalTitle(url)` 中注册标题映射（所有 `lucent://` 协议页均自动隐藏原生 `WebContentsView`，零开销秒开）。
2. 在 `src/renderer/pages/` 新建页面组件，根容器直接透明承接外层的 `rounded-[20px] liquid-glass-sheet` 面板，无需再画外框或背景。
3. 在 `src/renderer/chrome-main.tsx` 的内部路由分发处添加匹配分支，并在 `TopBar` / `overlay-main.tsx`（`Ctrl+K`）挂载入口。

### 5.2 新增可覆盖在第三方网页之上的浮层与菜单（解决 Electron Z-Order 遮挡）
> **切记**：第三方网页使用独立原生 `WebContentsView`，Chrome UI 内的 HTML 弹窗会被网页遮挡；同时**禁止使用系统原生灰色 `Menu.popup()`** 破坏统一视觉风格！
- **模态菜单与悬浮框（右键菜单、浏览器 `···` 主菜单、收藏夹悬浮框、下载悬浮框、历史悬浮框、命令面板、外观工坊）**：统一将 `overlayView` 铺满全窗口（`positionFullOverlay()`，透明背景 + `borderRadius(0)`），在 [OverlayPopovers.tsx](../src/renderer/overlay/OverlayPopovers.tsx) 中使用 `ModalBackdrop` 实现点击外部即关闭、完整保留多层次投影与 Framer Motion 弹簧缩放而不被裁切。
- **非模态悬浮条（划词浮层、`Ctrl+F` 页内查找）**：仍按组件精确矩形尺寸定位 `overlayView.setBounds()`，保证用户在使用时可以无阻碍地滚动和点击底层网页。
- **可停靠内置面板（如自研液态玻璃 DevTools）**：在 [DevToolsPanel.tsx](../src/renderer/devtools/DevToolsPanel.tsx) 中以 `.liquid-glass-sheet` 渲染，主进程 `layoutViews()` 根据 `devtoolsDock ('right' | 'bottom')` 与拖拽尺寸精确扣除网页 `WebContentsView` 的右/下边距，实现与原生视口 1:1 像素对齐。

### 5.3 新增主进程持久化存储与 IPC
1. 在 `src/main/data/` 创建独立 Store（使用 `app.getPath('userData')` 存放 JSON 或 Phase 4 的 SQLite），写入失败安全兜底。
2. 在 `src/shared/types.ts` 定义类型，在 `src/shared/ipc-channels.ts` 注册常量。
3. 在 `src/main/ipc/register-ipc.ts` 注册 `ipcMain.handle` / `ipcMain.on`，并在 `src/preload/chrome-preload.ts` 通过 `contextBridge` 暴露强类型方法。
