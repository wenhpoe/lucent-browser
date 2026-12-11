# Lucent Browser（v1.3.0）

**Lucent** 是一款本地优先（Local-First）、零遥测的跨平台原生 AI 浏览器，覆盖 **Windows x64**、**macOS（Apple Silicon `arm64` & Intel `x64`）** 与 **Android（Kotlin + Jetpack Compose + System Chromium WebView）** 四大平台。桌面端基于 `Electron 39.8.10 (BaseWindow + WebContentsView)` + `React 19` + `Tailwind CSS v4` 构建，全端支持 **GitHub 私有仓库端到端加密（E2EE）多端同步与静默跨设备传标签/分组**。

- **官方落地页（自动识别平台下载）**：https://wenhpoe.github.io/lucent-browser/
- **GitHub Releases 下载页**：https://github.com/wenhpoe/lucent-browser/releases

---

## 核心特性

- **Optical Glass 2.0 空间界面与 UI Studio 自由拼装**：全屏 3D 折叠丝绸动态光影画布、4 套丝绸主题、默认极简单行顶栏（支持一键自由拼装单行/双行/左侧垂直分组栏）、零闪烁常驻 `OverviewShell`（空间与全部标签平滑切换）、原生 **Chromium DevTools** 纯净直连。
- **极致性能、内存救星与无 GPU 兼容**：LRU 后台标签自动休眠与实时内存释放、全栈错误隔离与原子写入持久化、自动识别无独立 GPU / 虚拟机 / 云桌面并启用软件渲染光学降级模式（立省 120–180 MB 内存）。
- **三脑 AI Power Suite & 双语对照两级缓存**：DeepSeek 文本/R1 推理 + OpenAI 多模态视觉 + 本地语义记忆；内置深度研究、表格提取、AI Watch 网页巡检、工作流录制回放、Ghost Writer 行内写作、视频摘要、Page Vibe-Mods 与**免配置双引擎双语对照翻译（页面内存 + 本地持久化 LRU 两级缓存，二次点击 0ms 命中）**。
- **16 项内置超级百宝箱（零扩展开销）**：2/3/4 宫格分屏、单空间独立代理、多账号隔离容器、隐私反指纹护盾、磁吸中转架、置顶小窗与老板键、离线归档、媒体倍速/音量增强、内置 RSS 阅读器、专注番茄钟、X-Ray API Lab & CDP JSON Mock、多设备模拟、Raycast 命令面板（含汇率/计算）。
- **原生 32 工具 MCP 服务 & Ego-Lite 实时接管 HUD**：仅监听 `127.0.0.1` 的 stdio / Streamable HTTP MCP 服务与 Ego-Lite CLI，支持后台独立 AI 任务空间（共享登录态不抢焦点）、增量差量 `@N` 快照、Set-of-Mark 视觉标注、敏感操作保护盾、防误触锁层、AI 实时虚拟光标与一键「接管 / 交还给 Agent」。
- **GitHub E2EE 多端云同步 & Android 原生客户端**：
  - GitHub OAuth Device Flow / PAT 登录，自动在用户账号下创建私有仓库 `lucent-browser-sync`；
  - 采用与桌面/手机位级互通的 **Mode A 严格端到端加密（`PBKDF2-HMAC-SHA256 120k + AES-256-GCM`）**，云端零明文；
  - 基于 `ETag 304` 零配额轮询的**双向隔空传标签/分组**（桌面 ↔ 桌面 / 桌面 ↔ 安卓），接收端自动静默新建空间、100% 保留分组色彩与折叠态，导入标签默认休眠零卡顿；
  - 安卓端为纯原生 Kotlin + Jetpack Compose + 系统 Chromium WebView（仅 `~11 MB`），永久密钥签名支持无损覆盖升级。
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

## 四平台自动发版

仓库内置 [`.github/workflows/release.yml`](.github/workflows/release.yml)、[`.github/workflows/android-ci.yml`](.github/workflows/android-ci.yml) 与 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)。推送 `v*` 标签后自动在云端并行构建 **Windows `.exe`、macOS `arm64.dmg`、macOS `x64.dmg`、Android 永久签名 `.apk`**，同时生成零限流 `latest.json` 并同步刷新 GitHub Pages 官方落地页：

```bash
# 1. 同步更新 package.json、src/shared/version.ts、android/app/build.gradle.kts 版本号
# 2. 类型检查并提交推送标签
pnpm run typecheck
git add . && git commit -m "release(v1.3.1): <summary>"
git tag -a v1.3.1 -m "Lucent Browser v1.3.1"
git push origin main --tags
```

---

## 全量沉淀文档索引

| 文档 | 核心内容 |
| :--- | :--- |
| [`docs/REQUIREMENTS_AND_DECISIONS.md`](docs/REQUIREMENTS_AND_DECISIONS.md) | **产品需求基线与设计决策**：全量原始需求、视觉美学红线、明确否决/回退方案及非功能工程守则 |
| [`docs/CHANGELOG_HISTORY.md`](docs/CHANGELOG_HISTORY.md) | **全版本演进历史与工程踩坑录**：`v0.1` 创世期至 `v1.3.0` 完整里程碑、提交映射与 8 大核心排坑根因修复 |
| [`docs/CLOUD_SYNC_AND_ANDROID.md`](docs/CLOUD_SYNC_AND_ANDROID.md) | **GitHub E2EE 云同步与 Android 原生端规范**：OAuth/PAT、AES-256-GCM 跨端位级互通、ETag 304 静默传标签与 Android 架构 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | **系统架构与核心子系统（v1.3.0）**：Electron 39 多视图、纯净原生 DevTools、无 GPU 兼容、三脑 AI 套件、16 项百宝箱与密码库 |
| [`docs/UI_DESIGN_SYSTEM.md`](docs/UI_DESIGN_SYSTEM.md) | **Optical Glass 2.0 前端设计系统（v1.3.0）**：像素布局契约、UI Studio、软件降级规范、`motion.ts` 动效与 Android 单手操控 |
| [`docs/MCP_GUIDE.md`](docs/MCP_GUIDE.md) | **MCP 服务与 Ego-Lite AI 接管指南（32 工具）**：3 种接入方式对比选型、32 工具完整手册、敏感保护盾与协作 HUD |
| [`docs/RELEASE_AND_UPDATER.md`](docs/RELEASE_AND_UPDATER.md) | **四平台打包、零限流自动更新与官网发版 SOP**：安装器原理、Android 永久签名、三通道 `latest.json` 与标准发版流程 |
| [`mcp/skill/SKILL.md`](mcp/skill/SKILL.md) | 面向外部 AI Agent 的 Lucent 浏览器调用技能说明 |
