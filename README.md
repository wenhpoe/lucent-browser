# Lucent Browser

**Lucent** 是一款本地优先（Local-First）、基于 `Electron 35 (BaseWindow + WebContentsView)` + `React 19` + `Tailwind CSS v4` 构建的跨平台原生桌面 AI 浏览器（支持 **Windows x64** 与 **macOS Apple Silicon / Intel**）。

## 核心特性

- **Liquid Glass 空间界面与自由拼装工作室**：全屏 60fps WebGL 流体着色器画布、顶部单行/双行/左侧悬浮垂直标签栏自由切换、4 套实时光影主题、圆角与玻璃浓度自由调节、多工作空间（Spaces）与总览视图。
- **完整日常浏览器核心能力**：多色标签分组与折叠、全量标签秒搜（`Ctrl/⌘ + Shift + A`）、LRU 后台标签自动休眠与实时内存监控、双栏分屏、Shift+Click 轻窗预览（Peek）、内置密码库（safeStorage 加密 + 独立主密码锁屏）、广告护盾、书签/历史/下载/扩展管理、原生 Chromium DevTools 内嵌与拖拽调宽。
- **三脑协同 AI 路由 & Network X-Ray**：DeepSeek 文本与 R1 推理 + OpenAI 多模态视觉 + 本地语义记忆（Ollama / 离线向量），支持划词直达 AI、多标签横向对比、Network X-Ray 实时抓取底层 JSON 接口响应与 AI 网页 Autopilot。
- **原生 MCP 服务与 Ego-Lite 风格 AI 接管**：内置仅监听本机 `127.0.0.1` 的 Streamable HTTP / stdio MCP 服务（`mcp/lucent-mcp.mjs`）与代码驱动 CLI（`mcp/lucent-cli.mjs`），允许 Claude Code、Cursor、Codex、Antigravity 等外部 AI 在后台独立 AI 任务空间运行，共享真实登录态、绝不抢占当前标签焦点。
- **旗舰级跨平台安装程序 & 应用内自动更新**：
  - Windows 单文件 Liquid Glass 独立安装程序（`Lucent-Browser-Setup-*.exe`）与 macOS 原生 `.app` / `.dmg` 安装镜像（arm64 & x64）；
  - 应用内直连 **GitHub Releases** 自动检测新版本、实时进度条下载、重启一键无损覆盖升级（保留全部标签页、分组、书签、密码库与设置）。

## 开发与打包

```bash
# 安装依赖
pnpm install

# 开发模式（热重载）
pnpm run dev

# 类型检查
pnpm run typecheck

# 构建 Windows 单文件安装程序 (release/Lucent-Browser-Setup-<version>.exe)
pnpm run package:installer

# 构建 macOS 原生应用与 DMG 镜像 (需在 macOS 上运行)
pnpm run package:mac
```

## 发版与多设备自动更新

仓库内置 [`.github/workflows/release.yml`](.github/workflows/release.yml)，推送 `v*` 版本标签后会自动在云端并行构建 **Windows `.exe`** 与 **macOS `arm64/x64 .dmg`** 并发布至 GitHub Releases；所有已安装设备将在应用内自动检测并支持一键升级：

```bash
# 1. 同步更新 package.json 与 src/shared/version.ts 中的版本号
# 2. 提交并推送版本 Tag
git add . && git commit -m "release: v1.0.1"
git tag v1.0.1 && git push origin main --tags
```

## 文档索引

| 文档 | 内容说明 |
| :--- | :--- |
| [`docs/UI_DESIGN_SYSTEM.md`](docs/UI_DESIGN_SYSTEM.md) | Liquid Glass 设计规范、三大骨架像素契约、UI Studio 自由拼装与高频动效物理参数 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Electron 多视图架构、内存休眠优化、三脑 AI、AES-256-GCM 密码库与 Web 兼容基线 |
| [`docs/MCP_GUIDE.md`](docs/MCP_GUIDE.md) | 本地 MCP 服务、19 个工具完整清单、客户端接入配置与 Ego-Lite 代码驱动 CLI 指南 |
| [`docs/RELEASE_AND_UPDATER.md`](docs/RELEASE_AND_UPDATER.md) | Windows/macOS 安装程序原理、应用内自动更新全链路与多电脑发版标准 SOP |
| [`mcp/skill/SKILL.md`](mcp/skill/SKILL.md) | 面向外部 AI Agent 的 Lucent 浏览器调用技能说明 |

