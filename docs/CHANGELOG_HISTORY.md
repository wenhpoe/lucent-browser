# Lucent Browser · 全版本演进历史与工程踩坑录（v0.1 – v1.10.3）

> 本文档完整记录 **Lucent Browser** 从最初雏形到 `v1.10.3`（Windows + macOS arm64/x64 + Android 四平台发布）的完整里程碑、对应 Git 提交记录、验证数据以及研发过程中解决的关键底层技术难题。

---

## 1. 阶段零：创世孵化期（Pre-v1.0.0）

在首个 GitHub 公开版 `v1.0.0` 提交之前，项目在本地完成了连续多轮高密度原型与功能迭代，奠定了 Lucent 的核心底座：

1. **视觉体系多轮演化定型**：
   - 从初代多框堆砌版本反复收敛，否决高噪边框与低对比度配色，最终确立 **Optical Glass 2.0 液态玻璃 + 3D 折叠丝绸动态背景（4 套主题）**；
   - 设计并对比 A / B / C 三套顶栏骨架方案，最终以 **方案 A（单行弹性液态玻璃）** 为默认，同时构建 **UI Customization Studio（`Ctrl/⌘+Shift+U`）** 支持自由拼装单行/双行/左侧垂直栏、材质与工具栏排序；
   - 经多轮概念图迭代（否决扁平与常规菱形），最终选定 **Concept 03（Dichroic Sculpture 3D 异形双色光学折光雕塑）** 作为品牌图标。
2. **完整日常浏览器与内存救星**：
   - 实现 Electron `BaseWindow + WebContentsView` 多视图隔离、透明 `overlayView` 液态玻璃右键菜单与悬浮窗、全套浏览器设置、多色标签分组、全量标签秒搜（`TabDeck`）、双栏分屏与 `Shift+Click` 轻窗预览（Peek）；
   - 实现 Chromium 进程裁剪 + **LRU 后台标签自动休眠（Hibernation）** 与性能监控悬浮窗，解决多标签内存暴涨痛点；
   - 补齐 12 项 Chrome 原生核心能力（多级书签、历史、下载、表单自动填充、站点权限、广告护盾、Chrome 扩展加载、全局媒体/画中画、系统代理、拼写检查、无痕窗口、默认浏览器注册）；
   - 实现 Windows 系统托盘常驻与正常退出入口。
3. **安全密码库、Web 兼容与夸克浏览器全量迁移**：
   - 实现加密密码库（`safeStorage` + 自定义主密码 `scrypt + AES-256-GCM` 锁屏 + TOTP 动态验证码），修复网页表单一键填充后弹窗重复弹出的体验问题；
   - 完成标准 Web 兼容性修正（保持真实 UA 与 `Sec-CH-UA` 一致），解决 Cloudflare Turnstile 等认证校验失败问题；
   - 实现从夸克浏览器迁移收藏夹、账号密码、已打开标签页及全部标签分组（含已关闭/折叠分组），开机无缝恢复。
4. **原生 MCP 生态与跨平台自研安装包**：
   - 构建本地 MCP 服务（初始 19 工具）+ 零依赖 stdio 桥接器 + Ego-Lite CLI + Agent Skill；
   - 自研 Windows 68KB `.NET 4.x` C# Liquid Glass 单文件安装/升级器与 macOS `.app`/`.dmg` 打包管线；
   - 实现应用内 GitHub Releases 自动更新与 GitHub Actions 自动化发版。

---

## 2. 全版本里程碑总览（v1.0.0 – v1.10.3）

### v1.10.3 桌面版扫码登录兼容性

- 改善桌面版微信扫码登录的兼容性，减少在 Apifox 等网站扫码后又回到登录页的情况。
- 普通窗口、隔离空间和无痕窗口统一使用新的网页浏览器标识，保留 Lucent 名称和实际 Chromium 版本。

### v1.10.2 桌面浏览器标识与登录自动填充

- 桌面版的 AI 搜索和免费翻译沿用浏览器网络栈提供的标识，搜索请求也会沿用默认语言设置。
- 从手机模拟切回桌面或重置设备时，清除原有的手机标识。快速切换设备时，按操作顺序应用设置。
- 桌面版移除登录框中的通行密钥自动填充标记，减少意外提示，保留账号密码自动填充和手动使用通行密钥的入口。

### v1.10.1 桌面端默认使用原生 Canvas 和 WebRTC

- 桌面版默认使用 Chromium 原生的 Canvas 和 WebRTC。网页导出画布时不再默认添加噪点，音视频通话可直接连接。
- 升级后保留已保存的开关。要恢复原生行为，请在「隐私防护盾」中关闭 Canvas 指纹微扰动和 WebRTC 真实 IP 防泄露保护，再刷新网页。
- 关闭这两项保护后，网站更容易识别设备，使用代理时也可能获知真实 IP。需要保护时可分别开启。

### v1.10.0 桌面浏览体验升级

- 桌面端为当前网页和后台标签分别显示加载进度。关闭当前标签后，若接替的网页首次加载遇到临时网络错误，浏览器会自动重试一次。
- 悬停标签可预览网页，休眠标签保持休眠。恢复时显示上次浏览画面，可以停止加载，遇到网络错误可手动重试。
- 关闭标签或移除书签后可直接撤销。下载工具栏按钮会在文件大小已知时显示进度。
- 地址栏按类别展示标签、书签和历史记录，支持本地计算与复制结果。可按网站开启沉浸阅读，滚动时自动收起或唤回工具栏。
- 新标签页支持继续浏览、常用网站拖动排序和右键固定。在界面工作室可调整网页融色、玻璃光泽和随时间变化的背景。
- 天气、日程和待办默认关闭，天气需设置城市后才查询。日程和待办保存在本机。
- 优化标签切换、搜索建议和侧栏动效，适配减少动态效果偏好和软件渲染。

### v1.9.1 桌面性能与同步稳定性

包含 v1.9.0 标签的全部改动。该标签未通过 Windows 接管验收，未发布安装包。原生点击现等待页面绘制完成，再次确认控制权后发送输入。

- 桌面窗口一次遍历汇总标签和空间。MCP 按需查询目标，命令面板与标签菜单只读取当前空间。IPC 注册按业务拆分，保留已有调用方式。
- 任务单独变化时只发送任务列表。工具栏只订阅任务计数、等待状态和提示内容，任务中心仍然显示完整步骤。
- 统一标签加载、休眠与恢复。修复休眠标签直接导航后仍标为休眠的问题，批量回收后台页时合并状态通知。
- 修复切换分屏和移动标签后画面与选中项不一致、关闭标签或退出概览后网页空白的问题。恢复会话时清理错误的跨空间分屏引用。
- 修复连续打开和关闭概览的竞争，以及新建窗口时报错的问题。连续唤醒后及时检查活跃网页上限。
- 后台 AI 页面空闲时停止绘制，重新操作时恢复。控制提示复用已绘制的光晕，减少全屏阴影重绘。
- 增加 500 标签计算基准和 200 标签 Electron 运行基准，运行方法见[架构文档](ARCHITECTURE.md)。

#### 合并 v1.8.1 稳定性修复

- 桌面端为巡检、工作流、网页修改、自动填充、容器及 RSS 保存删除时间。已有列表可直接读取，首次记录删除后，本地文件改为同时包含列表和删除记录的对象。降级前请备份资料。删除和编辑同一时间发生时以删除为准，后续较新的编辑可以恢复条目。
- 桌面端在全量同步的收件阶段失败时显示部分成功，可单独重试。Android 的全量同步与轮询遵守自动接收开关，手动收件不受此限制。
- 巡检每 30 秒按到期时间调度，后台并发上限为 2。连续失败后逐步延长间隔，同一规则的相同页面内容在 30 分钟内不重复提醒。

### 已发布版本

| 版本 | 日期 | 核心提交 | 里程碑亮点 |
| :--- | :---: | :---: | :--- |
| **`v1.0.0`** | 2026-12-10 | `03af6b8` / `8362982` / `ee40123` | 首个公开完整版：Liquid Glass UI、三脑 AI、19 工具 MCP、Windows/macOS 安装包、自动更新与 v1.0.0 四篇基础文档 |
| **`v1.0.1`** | 2026-12-10 | `9a37994` | **彻底根治 macOS Tahoe / MacBook Air 启动严重卡死**：升级 Electron `39.8.10`、Metal 合成器修复、隐藏标题栏、规避 Keychain 阻塞弹窗、inside-out 签名 |
| **`v1.0.2`** | 2026-12-10 | `70938de` | **零闪烁常驻 `OverviewShell`**（空间 ↔ 全部标签平滑切换不重开）+ Windows/macOS 进程名统一重塑为 `Lucent` |
| **`v1.0.3`** | 2026-12-10 | `3570abf` | **「全部标签」默认聚焦当前活跃空间**（支持一键切换查看跨空间全部标签） |
| **`v1.0.4`** | 2026-12-11 | `b4836df` | **Ego-Lite 实时接管 HUD**：AI 操控钴蓝流光框 + 防误触透明锁层 + 实时移动 AI 虚拟光标 + 底部「接管 / 交还给 Agent / 终止任务」悬浮条 |
| **`v1.1.0`** | 2026-12-11 | `e69ad80` | **AI Power Suite 全套上线**：Deep Research、Data Extractor、AI Watch、Workflows 录制回放、Ghost Writer、Video Digest、Page Vibe-Mods、Memory Recall + 双引擎免配置双语对照翻译 |
| **`v1.2.0`** | 2026-12-11 | `94ffe16` / `34c5698` / `9dc08ce` | **16 项超级百宝箱全量落地** + **双语对照翻译两级缓存**（页面 DOM + 本地持久化 LRU）+ `macos-15-intel` 交叉编译 `mac-arm64.dmg` |
| **`v1.2.1`** | 2026-12-11 | `a38ad84` – `6f96fcf` | **官方落地页上线 GitHub Pages**（1:1 Optical Glass 2.0 质感、零闪烁、Commit Hash 缓存刷新；按用户意愿移除交互沙箱）+ 空间与全部标签页背景统一为 3D 丝绸画布 |
| **`v1.2.2`** | 2026-12-11 | `4b9e368` | **彻底消灭自动更新 GitHub API 403 限流**：三通道零配额清单架构（Release CDN `latest.json` → Pages `latest.json` → HTML 重定向） |
| **`v1.2.3`** | 2026-12-11 | `8bf70fe` | **性能/稳定性全栈优化 + 无 GPU 极速兼容模式 + MCP 12 项实战升级（19 → 32 工具）+ 纯净 Chrome 原生 DevTools（彻底移除自定义内置壳）** |
| **`v1.2.4`** | 2026-12-11 | `ae92312` | **GitHub 登录 + Mode A 端到端加密多端云同步 + 静默跨设备传标签/分组**（私有仓库 + `ETag 304` 零配额轮询 + 自动新建空间且导入标签默认休眠） |
| **`v1.3.0`** | 2026-12-11 | `41ad6b0` / `4c3b8a3` / `fbd543a` | **Lucent Browser for Android 原生客户端发布**（Kotlin + Jetpack Compose + System Chromium WebView，`11.1 MB` 永久签名 APK，桌面↔手机 E2EE 位级互通） |
| **`v1.3.1`** | 2026-12-13 | `e8c1ed5` | GitHub 返回 401 时暂停桌面同步，保留原配置并支持重新授权。 |
| **`v1.3.2`** | 2026-12-13 | `fe7710f` | 支持配置 GitHub Client ID 和跨设备扫码授权。 |
| **`v1.3.3`** | 2026-12-13 | `fa2dc7e` | 保留窗口最小化期间的布局，恢复后重新计算页面尺寸。 |
| **`v1.3.4`** | 2026-12-13 | `1946c51` | 先核验 GitHub 授权，再决定是否需要重新登录，保留桌面同步凭据。 |
| **`v1.4.0`** | 2026-12-15 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.4.0) | AI 任务中心、MCP 连接诊断、设备级加密同步和 Android 账号隔离。 |
| **`v1.4.1`** | 2026-12-15 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.4.1) | 修复导航中止、跨窗口停止、任务截图归属与同步后数据覆盖问题。 |
| **`v1.5.0`** | 2026-12-17 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.5.0) | 桌面动态场景、组件独立材质、标签分组继承与收藏编辑。 |
| **`v1.6.0`** | 2026-12-18 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.6.0) | 桌面 AI 静默下载、截图与文件导出、任务中心进度及 Windows 受控安装。 |
| **`v1.7.0`** | 2026-12-18 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.7.0) | 桌面新标签页搜索联想、导航预连接和休眠标签预热。 |
| **`v1.8.0`** | 2026-12-19 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.8.0) | Android 单手浏览、资料库、跨设备发送与应用内更新。 |
| **`v1.10.2`** | 2026-12-22 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.10.2) | 桌面搜索与翻译沿用原生请求标识，修复设备模拟残留，减少通行密钥自动提示。 |
| **`v1.10.1`** | 2026-12-22 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.10.1) | 桌面端默认使用原生 Canvas 和 WebRTC，保留已保存的保护设置。 |
| **`v1.10.0`** | 2026-12-20 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.10.0) | 桌面端新增标签预览、加载恢复、沉浸阅读与新标签页组件。 |
| **`v1.9.1`** | 2026-12-19 | [版本标签](https://github.com/wenhpoe/lucent-browser/releases/tag/v1.9.1) | 降低后台绘制开销，修复分屏、标签休眠、跨设备同步与巡检问题。 |

---

## 3. 详细演进脉络

### 3.1 macOS 稳定性与视觉体验精雕（`v1.0.1` – `v1.0.4`）
- **`v1.0.1` (`9a37994`)**：针对 MacBook Air（macOS Tahoe）用户反馈“打开后非常卡、什么也点不了”，将运行时由 Electron 35 升级至 **`39.8.10`**，调整 Metal 合成与窗口阴影/透明策略，避免在主线程触发 macOS Keychain 同步阻塞弹窗（改为本地派生密钥兜底），并修正 `.app` inside-out `codesign` 签名顺序。
- **`v1.0.2` (`70938de`)**：重构空间总览与全量标签总览为共享常驻外框 `OverviewShell`，顶部切换胶囊常驻不动，切换两个视图时彻底消除闪屏；同步修正 Windows `Lucent.exe` PE 产品名与 macOS `CFBundleName` / `Info.plist`，任务管理器与活动监视器均清晰显示 `Lucent`。
- **`v1.0.3` (`3570abf`)**：按多空间重度使用反馈，将 `TabDeck` 默认筛选范围由“跨空间全部标签”改为“当前活跃空间”，显著降低视觉干扰。
- **`v1.0.4` (`b4836df`)**：落地 Closed Shadow DOM 隔离的 Ego-Lite 协作 HUD，解决 AI 自动操作时用户误触、不知道 AI 正在干什么、以及随时介入接管的完整人机协作体验。

### 3.2 AI 深度引擎与 16 项超级效率套件（`v1.1.0` – `v1.2.1`）
- **`v1.1.0` (`e69ad80`)**：上线 8 大 AI 场景模块（Deep Research / Data Extractor / AI Watch / Workflows / Ghost Writer / Video Digest / Page Vibe-Mods / Memory Recall），并修复此前双语翻译无法使用的问题，推出免 API Key 的双引擎（优先免配置通道 + 可选 LLM 高精润色）双语对照翻译。
- **`v1.2.0` (`94ffe16` / `34c5698` / `9dc08ce`)**：一次性交付用户全选的 16 项超级百宝箱（多图平铺 2/3/4 宫格、单空间代理、多账号容器、隐私护盾、磁吸中转架、迷你浮窗+老板键、离线归档、媒体倍速/音量增强、RSS 阅读器、专注番茄钟、X-Ray API Lab & CDP Mock、多设备模拟、Cloud Sync v1、Raycast 命令面板）；随后补齐**两级双语翻译缓存**（DOM 内存即时复用 + 磁盘持久化 LRU 缓存）；在 CI 中引入 `hdiutil create` 重试机制（`fecf997`）与 `macos-15-intel` 交叉打包 `arm64.dmg`（`9dc08ce`），解决 GitHub 免费 runner 队列限制。
- **`v1.2.1` (`a38ad84` – `6f96fcf`)**：上线官方落地页 `https://wenhpoe.github.io/lucent-browser/`（`.github/workflows/pages.yml`）。历经 4 次精修：从初版对齐 Optical Glass 2.0 4 主题（`f44b99f`）→ 升级编辑部式分栏并消除丝绸背景闪烁（`deb943c`）→ 自动 Commit Hash 清除浏览器 CSS/JS 缓存（`beff892`）→ 尝试并按用户最终意见撤回落地页交互沙箱（`413de9b` / `4ece090`）；同时将客户端内「空间」与「全部标签」总览背景升级为统一的 3D 丝绸折光画布（`90b1b9f`）。

### 3.3 零限流更新、无 GPU 兼容、32 工具 MCP 与纯净原生 DevTools（`v1.2.2` – `v1.2.3`）
- **`v1.2.2` (`4b9e368`)**：用户在发版测试更新时触发 `GitHub API 返回 HTTP 403: API rate limit exceeded`。发版流水线改在构建时自动生成静态 `latest.json` 并同时发布到 GitHub Release CDN 与 GitHub Pages，客户端检查更新实现 **0 次 GitHub API 消耗**。
- **`v1.2.3` (`8bf70fe`)**：三大高价值升级合入一版：
  1. **全栈性能与无 GPU 兼容**：新增全局 `ErrorBoundary`、AI 流式输出 `rAF` 批处理、Session/Vault 原子写入、单标签渲染崩溃优雅恢复、统一弹簧动效原语（`src/renderer/styles/motion.ts`），以及 `src/main/system/graphics-capability.ts`（自动识别无 GPU / 虚拟显卡 / 远程桌面并降级至 `:root[data-graphics-tier="software"]`，同时支持设置中手动切换 `auto | gpu | software`）。
  2. **MCP 12 项实战升级（19 → 32 工具）**：补齐增量差量快照、批量操作、悬停/双击/右键/拖拽/原生弹窗、Set-of-Mark 编号截图、网络静默等待、敏感操作保护盾、文件上传/下载管理、结构化表格提取、带登录态 `page_fetch`、CDP Mock 路由、设备模拟、离线归档、本地记忆搜索与书签操作。实测通过 26/26 端到端 Electron 断言。
  3. **纯净 Chrome 原生 DevTools**：彻底移除自定义 `DevToolsPanel` 与 `devtoolsView`，所有快捷键与菜单入口 100% 呼出纯粹的 Chromium 原生 DevTools，终结“双 DevTools 面板并排出现”的历史问题。

### 3.4 多端 E2EE 云同步与安卓原生客户端（`v1.2.4` – `v1.3.0`）
- **`v1.2.4` (`ae92312`)**：交付 GitHub OAuth Device Flow + PAT 登录、自动创建私有仓库 `<login>/lucent-browser-sync`、Mode A 端到端加密（`AES-256-GCM + PBKDF2 120k`）、可移植设置过滤同步、多设备实时在线快照，以及基于 `ETag / If-None-Match`（HTTP `304`）的零配额自动静默跨设备传标签/分组（导入自动新建空间、保留全部组名/色值/折叠状态且标签默认休眠）。通过双 Electron 实例 16/16 实机联调断言。
- **`v1.3.0` (`41ad6b0` → `fbd543a`)**：独立交付纯原生安卓端 `android/`（16 个 Kotlin 文件，Kotlin 2.0 + Jetpack Compose + Material 3 + System Chromium WebView），通过桌面↔安卓加解密互通 JUnit 单测验证；生成 10,000 天永久 RSA-2048 签名密钥存入 GitHub Secrets；扩展 `.github/workflows/release.yml` 为 **Windows `.exe` + macOS `arm64.dmg` + macOS `x64.dmg` + Android `.apk` 四平台自动发布**，并同步更新官网自动识别安卓设备下载。

### 3.5 可验证的 AI 任务与跨设备同步（v1.4.0）

- 在 AI 任务中心查看执行步骤和截图，随时接管、交还或停止任务。
- MCP 连接诊断覆盖工具发现、网页交互和截图交付，修复单击重复提交。
- 桌面和 Android 同步时保留书签删除记录，跨设备接收标签后重启也能去重。
- 多个普通窗口共用设备同步队列，无痕和临时任务页面不进入普通设备快照。WebDAV 使用条件写入，遇到版本冲突时重新读取并合并。
- 关键数据采用原子替换和备份恢复。Android 账号切换后隔离本地会话，旧账号的延迟回调不再更新当前账号。
- 发布前在隔离目录中运行 Electron 自检，核对真实图片、表单提交次数和用户接管行为。中断任务保留记录，恢复时不会自动重放提交操作。

### 3.6 控制权与同步数据修复（v1.4.1）

- MCP 在导航前建立控制，异步等待结束时重新检查连接、目标页面和用户控制权，避免迟到的回调重新开始已停止的操作。
- 任务中心按运行 ID 找到实际执行研究、自动操作或工作流的窗口。切换任务后，旧请求返回的截图会被丢弃。
- 自动填充资料、工作流、页面改造、巡检规则和 RSS 订阅使用设备共享记录。保存后再通知窗口刷新，失败时保留原有内存状态并提示用户。
- 覆盖导航期间停止与接管、双窗口中止、截图乱序、加密合并后继续编辑、离线重启和备份恢复的回归测试。

### 3.7 桌面空间主题和组件材质（v1.5.0）

- 新标签页新增「月照青屿」与 8 套本地动态场景，支持暂停、恢复和静态首帧。工作室保留原有主题与自定义布局。
- 支持不透明、内部毛玻璃和系统毛玻璃，允许 12 类组件单独选择材质。旧版不透明度设置保留原有视觉效果。
- 从分组中的标签页打开链接时，新标签继承来源空间和分组。收藏列表支持编辑已有书签的名称及文件夹。

### 3.8 桌面 AI 文件管理与受控安装（v1.6.0）

- 内置助手、MCP 和 CLI 共用本机文件服务。AI 可在独立任务目录下载、保存截图以及导出 CSV、PDF 和 HTML，人工下载设置保持不变。
- 任务中心与下载管理器联动，支持查看保存位置、拒绝请求、切换到安全目录及接管操作。Windows 优先选择合规的 D 盘，排除 E 盘和外接设备。
- 新增 `lucent_storage_plan`、`lucent_download` 和 `lucent_software`。受控安装首批支持 Windows x64 的 Blender 官方便携 ZIP，交互式安装交由用户处理。

---

### 3.9 桌面搜索联想与网页加载优化（v1.7.0）

- 探索模式先显示收藏、访问记录、同空间同容器标签和搜索历史，再补充搜索引擎推荐词。无痕窗口仅匹配收藏，AI 模式不请求联想。
- 普通浏览减少逐资源的设置复制和实时网络通知，保留网络快照。悬停时按当前会话预连接，休眠标签只预热空白视图。

### 3.10 Android 单手浏览与应用内更新（v1.8.0）

- Android 首页统一搜索与 AI 提问入口，地址栏移到底部。可自定义工具栏，也能切换四套丝绸主题。
- 在资料库集中管理书签、本机历史、下载和最近关闭的标签。发送网页时可选接收设备，并按标签、分组或空间发送。
- 在「设置 → 关于 Lucent」检查新版。支持后台下载和断点续传，安装前会核对文件和签名，再由你在 Android 系统中确认。

## 4. 关键工程踩坑与根因修复备忘录

记录研发中最具复发风险的 8 个底层陷阱，供后续维护直接避坑：

| # | 问题现象 | 根本原因 | 最终根治方案 |
| :---: | :--- | :--- | :--- |
| 1 | **macOS Tahoe / MacBook Air 打开后严重卡死无法点击** | Electron 35 在新系统 Metal 合成层异常，且主进程冷启动触发同步 Keychain 授权弹窗阻塞事件循环 | 升级至 Electron **`39.8.10`**，调整无边框透明合成参数，改用异步/本地兜底加密避免 Keychain 阻塞，并对 `.app` 执行 inside-out 签名（`9a37994`） |
| 2 | **打开开发者工具时同时弹出两个 DevTools 面板** | Electron 39 的 `WebContentsView` 原生内置停靠 DevTools，与自绘的 `DevToolsPanel` 容器并存导致双开 | 彻底删除 `DevToolsPanel` 与 `devtoolsView` 包装层，全量入口直连 `wc.openDevTools()` 并监听 `devtools-opened/closed` 同步状态（`8bf70fe`） |
| 3 | **应用内检查更新报错 `GitHub API 返回 HTTP 403`** | 未登录请求 `api.github.com` 按共享出口 IP 仅限 60 次/小时，极易耗尽 | CI 产出自托管静态清单 `latest.json` 并同步发布到 Release CDN 与 GitHub Pages，客户端优先零配额通道，彻底绕开 API 限流（`4b9e368`） |
| 4 | **无 GPU 模式下 `backdrop-filter: none` 被打包工具吞掉** | 同时手写 `-webkit-backdrop-filter: none !important` 与 `backdrop-filter: none !important` 时，Tailwind v4 的 LightningCSS 压缩器会误删标准属性 | 在软件降级样式块中**仅保留标准写法 `backdrop-filter: none !important`**，经构建产物反查验证生效（`8bf70fe`） |
| 5 | **MCP Streamable HTTP 在大模型思考间隔报 `ECONNRESET`** | Node.js `http.Server` 默认 `keepAliveTimeout` 仅 5 秒，而客户端 HTTP 连接池复用超过 5 秒的空闲 Socket | 在 `src/main/mcp/mcp-server.ts` 显式调高 `srv.keepAliveTimeout = 65_000` 与 `srv.headersTimeout = 66_000`（`8bf70fe`） |
| 6 | **MCP 敏感操作确认后 `bypassGuard: true` 仍被锁住** | 触发敏感保护盾时直接复用 `requestAgentHumanTakeover`，导致会话标记为用户手动接管，拒绝后续自动放行 | 在 `agent-runtime.ts` 引入独立 `guardPausedSpaces` 集合区分“保护盾暂停”与“用户手动接管”，仅前者允许 `bypassGuard: true` 恢复（`8bf70fe`） |
| 7 | **后台 AI 标签页退出手机模拟后宽度卡在 `393px`** | 隐藏后台标签仅清除 `Emulation.setDeviceMetricsOverride` 不会主动回弹视口宽度 | 在 `preset === 'reset'` 且目标标签处于后台不可见时，显式回写标准桌面 `1280×860` 视口指标（`8bf70fe`） |
| 8 | **GitHub Actions 报错拒绝在步骤 `if:` 中引用 `secrets.*`** | GitHub Actions 语法不允许在 `steps[].if` 表达式直接访问 `secrets` 上下文 | 将 `ANDROID_KEYSTORE_BASE64` 映射进步骤 `env:`，在 shell 脚本内以 `if [ -n "$ANDROID_KEYSTORE_BASE64" ]` 判断（`4c3b8a3`） |
