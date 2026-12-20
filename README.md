# Lucent Browser（v1.10.0）

**Lucent** 是一款本地优先（Local-First）、零遥测的跨平台原生 AI 浏览器，覆盖 **Windows x64**、**macOS（Apple Silicon `arm64` & Intel `x64`）** 与 **Android（Kotlin + Jetpack Compose + System Chromium WebView）** 四大平台。桌面端基于 `Electron 39.8.10 (BaseWindow + WebContentsView)` + `React 19` + `Tailwind CSS v4` 构建，全端支持 **GitHub 私有仓库端到端加密（E2EE）多端同步与静默跨设备传标签/分组**。

- **官方落地页（自动识别平台下载）**：https://wenhpoe.github.io/lucent-browser/
- **GitHub Releases 下载页**：https://github.com/wenhpoe/lucent-browser/releases

---

## 核心特性

- **桌面空间主题与界面工作室**：13 套主题包含 8 套可暂停的动态场景，支持在单行、双行和垂直标签布局之间切换。按 `Ctrl/⌘+Shift+U` 打开工作室，调节玻璃的透明度、模糊程度及 12 类组件的独立材质。
- **极致性能、内存救星与无 GPU 兼容**：LRU 后台标签自动休眠与实时内存释放、全栈错误隔离与原子写入持久化、自动识别无独立 GPU / 虚拟机 / 云桌面并启用软件渲染光学降级模式（立省 120–180 MB 内存）。
- **三脑 AI Power Suite & 双语对照两级缓存**：DeepSeek 文本/R1 推理 + OpenAI 多模态视觉 + 本地语义记忆；内置深度研究、表格提取、AI Watch 网页巡检、工作流录制回放、Ghost Writer 行内写作、视频摘要、Page Vibe-Mods 与**免配置双引擎双语对照翻译（页面内存 + 本地持久化 LRU 两级缓存，二次点击 0ms 命中）**。
- **16 项内置超级百宝箱（零扩展开销）**：2/3/4 宫格分屏、单空间独立代理、多账号隔离容器、隐私反指纹护盾、磁吸中转架、置顶小窗与老板键、离线归档、媒体倍速/音量增强、内置 RSS 阅读器、专注番茄钟、X-Ray API Lab & CDP JSON Mock、多设备模拟、Raycast 命令面板（含汇率/计算）。
- **AI 文件管理**支持按任务静默下载、保存截图和导出 CSV、PDF、HTML。人工下载沿用原有设置。Windows 排除 E 盘和外接存储，受控安装首批支持 Blender 官方 x64 便携包。
- **原生 35 工具 MCP 服务 & Ego-Lite 实时接管 HUD**：仅监听 `127.0.0.1` 的 stdio / Streamable HTTP MCP 服务与 Ego-Lite CLI，支持后台独立 AI 任务空间（共享登录态不抢焦点）、增量差量 `@N` 快照、Set-of-Mark 视觉标注、敏感操作保护盾、防误触锁层、AI 实时虚拟光标与一键「接管 / 交还给 Agent」。
- **GitHub E2EE 多端云同步 & Android 原生客户端**：
  - GitHub OAuth Device Flow / PAT 登录，自动在用户账号下创建私有仓库 `lucent-browser-sync`；
  - 采用与桌面/手机位级互通的 **Mode A 严格端到端加密（`PBKDF2-HMAC-SHA256 120k + AES-256-GCM`）**，云端零明文；
  - 基于 `ETag 304` 零配额轮询的**双向隔空传标签/分组**（桌面 ↔ 桌面 / 桌面 ↔ 安卓），接收端自动静默新建空间、100% 保留分组色彩与折叠态，导入标签默认休眠零卡顿；
  - Android 端采用 Kotlin、Jetpack Compose 和系统 Chromium WebView，支持底部地址栏、本机资料库和跨设备发送。在「设置 → 关于 Lucent」查看更新，安装前校验文件及签名。
- **零 API 限流应用内自动更新**：Windows 68KB `.NET 4.x` Liquid Glass 单文件安装器、macOS 原生 `.dmg`、Android 签名 `.apk`，桌面端通过 Release CDN / GitHub Pages 静态 `latest.json` 实现零 GitHub API 配额消耗的自动检测与一键无损升级。

---

## 本地开发与构建

### 桌面端（Windows / macOS）

```bash
# 安装依赖
pnpm install

# 开发模式（热重载）
pnpm run dev

# 类型检查
pnpm run typecheck

# 构建 Windows 单文件 Liquid Glass 安装程序 (release/Lucent-Browser-Setup-<version>.exe)
pnpm run package:installer

# 构建 macOS 原生应用与 DMG 镜像 (支持 LUCENT_MAC_ARCH=arm64 交叉打包)
pnpm run package:mac
```

### 安卓端（`android/`）

```bash
cd android

# 运行桌面↔安卓 E2EE 位级互通单测
./gradlew testDebugUnitTest

# 构建 Debug APK
./gradlew assembleDebug
```

---

## 自动化与数据恢复

- 顶栏的 **AI 任务** 打开任务记录。可以查看执行页面和已有截图、接管、交还或停止。中断后的任务保留记录和页面入口，恢复页面不会自动重放提交动作。
- 设置中的 **MCP 与 AI 接管** 提供七项本机回环检测。CLI 用法见 [MCP 指南](docs/MCP_GUIDE.md)。
- 关键 JSON 文件通过临时文件替换，保留上一份 `.bak`。解析损坏时隔离原文件，临时读取失败时暂停写回，直到成功重新加载。跨设备收件会把消息 ID 与导入会话一起提交。
- WebDAV 目录模式需要 MKCOL、PROPFIND、DELETE 和强 ETag。单文件地址仅同步主数据。不同步本机 MCP 端口和能力设置。

## 本地验收

运行 `pnpm test`、`pnpm run typecheck`、`pnpm run build` 后，在隔离环境启动 Electron。验证报告中任何必测项失败都会阻断对应桌面平台制品。

```powershell
$env:LUCENT_MCP_VERIFY = '1'
$env:LUCENT_MCP_VERIFY_REPORT = 'out/verify.json'
try {
  pnpm exec electron .
  if ($LASTEXITCODE -ne 0) { throw 'MCP verification failed' }
  node scripts/check-mcp-report.mjs out/verify.json
} finally {
  Remove-Item Env:LUCENT_MCP_VERIFY, Env:LUCENT_MCP_VERIFY_REPORT -ErrorAction SilentlyContinue
}
```

Android 使用 JDK 17 或 21、Android SDK 35 和 Gradle 8.10.2。在 android 目录运行 `gradlew.bat testDebugUnitTest`。网络断开、账号长期授权、跨设备真实同步和安装器启动仍需在目标设备上验证。

## 四平台自动发版

仓库内置 [`.github/workflows/release.yml`](.github/workflows/release.yml)、[`.github/workflows/android-ci.yml`](.github/workflows/android-ci.yml) 与 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)。推送 `v*` 标签后自动在云端并行构建 **Windows `.exe`、macOS `arm64.dmg`、macOS `x64.dmg`、Android 永久签名 `.apk`**，同时生成零限流 `latest.json` 并同步刷新 GitHub Pages 官方落地页：

```bash
# 修改 package.json 版本后生成并校验所有平台的版本与 MCP 目录
pnpm run version:sync
pnpm run mcp:sync-catalog
pnpm run version:check
node scripts/sync-mcp-docs.mjs --check
pnpm run typecheck
pnpm test
git diff --cached --stat
# 核对已暂存的发版文件，排除本地设计草稿与验收报告
git commit -m "release(v1.10.0): <summary>"
git tag -a v1.10.0 -m "Lucent Browser v1.10.0"
git push origin main
git push origin v1.10.0
```

---

## 全量沉淀文档索引

| 文档 | 核心内容 |
| :--- | :--- |
| [`docs/REQUIREMENTS_AND_DECISIONS.md`](docs/REQUIREMENTS_AND_DECISIONS.md) | **产品需求基线与设计决策**：全量原始需求、视觉美学红线、明确否决/回退方案及非功能工程守则 |
| AI 自主下载与受控安装（方案 B，Windows 桌面端） | [需求与验收](docs/AI_FILES_REQUIREMENTS.md) · [技术设计](docs/AI_FILES_DESIGN.md) · [实施顺序与验证](docs/AI_FILES_IMPLEMENTATION.md) |
| [`docs/CHANGELOG_HISTORY.md`](docs/CHANGELOG_HISTORY.md) | **全版本演进历史与工程踩坑录**：`v0.1` 创世期至 `v1.10.0` 完整里程碑、提交映射与 8 大核心排坑根因修复 |
| [`docs/CLOUD_SYNC_AND_ANDROID.md`](docs/CLOUD_SYNC_AND_ANDROID.md) | **GitHub E2EE 云同步与 Android 原生端规范**：OAuth/PAT、AES-256-GCM 跨端位级互通、ETag 304 静默传标签与 Android 架构 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | **系统架构与核心子系统（v1.10.0）**：Electron 39 多视图、纯净原生 DevTools、无 GPU 兼容、三脑 AI 套件、16 项百宝箱与密码库 |
| [`docs/UI_DESIGN_SYSTEM.md`](docs/UI_DESIGN_SYSTEM.md) | **Optical Glass 2.0 前端设计系统（v1.10.0）**：像素布局契约、UI Studio、软件降级规范、`motion.ts` 动效与 Android 单手操控 |
| [`docs/MCP_GUIDE.md`](docs/MCP_GUIDE.md) | **MCP 服务与 Ego-Lite AI 接管指南（35 工具）**：3 种接入方式对比选型、35 工具完整手册、敏感保护盾与协作 HUD |
| [`docs/RELEASE_AND_UPDATER.md`](docs/RELEASE_AND_UPDATER.md) | **四平台打包、零限流自动更新与官网发版 SOP**：安装器原理、Android 永久签名、三通道 `latest.json` 与标准发版流程 |
| [`mcp/skill/SKILL.md`](mcp/skill/SKILL.md) | 面向外部 AI Agent 的 Lucent 浏览器调用技能说明 |

<!-- generated-mcp -->
## Lucent CLI

~~~
  status                    Check local Lucent MCP health
  spaces                    List all browser Spaces & AI Task Spaces
  tabs [spaceId]            List browser tabs
  open <url> [spaceName]    Open URL in background AI Task Space
  snapshot [tabId]          Capture compact @1/@2 semantic snapshot
  screenshot [tabId] [--out <file.jpg>] [--full-page] [--chrome]
  click <tabId> <target> [--native]
  fill <tabId> <target> <text>
  diagnose                  Run connection and interaction checks
  read [tabId]              Extract clean Markdown text from tab
  console [tabId]           Read tab console logs & JS errors
  network [tabId]           Read tab HTTP/HTTPS & X-Ray JSON logs
  close-space <spaceId>     Close an AI Task Space
  run [--file <path>]       Run a multi-step async JS script (reads stdin if no --file)
~~~

## MCP (35)

- lucent_list_spaces
- lucent_use_or_create_task_space
- lucent_complete_task_space
- lucent_list_tabs
- lucent_open_tab
- lucent_close_tab
- lucent_navigate
- lucent_snapshot
- lucent_read_page
- lucent_screenshot
- lucent_click
- lucent_fill
- lucent_press_key
- lucent_scroll
- lucent_wait_for
- lucent_run_script
- lucent_console_logs
- lucent_network_logs
- lucent_request_human_attention
- lucent_batch_actions
- lucent_hover
- lucent_drag_and_drop
- lucent_handle_dialog
- lucent_upload_file
- lucent_storage_plan
- lucent_download
- lucent_software
- lucent_downloads
- lucent_extract_table
- lucent_page_fetch
- lucent_mock_route
- lucent_emulate_device
- lucent_save_page
- lucent_search_memory
- lucent_bookmarks
