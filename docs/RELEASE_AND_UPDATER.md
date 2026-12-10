# Lucent Browser · 跨平台安装包、应用内自动更新与发版 SOP（v1.0.0）

> 本文档完整沉淀 **Lucent Browser** 的 Windows 单文件 Liquid Glass 安装程序、macOS 原生 `.app`/`.dmg` 镜像打包、应用内 GitHub Releases 自动更新引擎，以及后续推送新版本到其他电脑的标准操作流程（SOP）。

---

## 1. Windows 单文件 Liquid Glass 安装程序

构建入口：`pnpm run package:installer`（依次执行 `electron-vite build` → [`scripts/package-exe.mjs`](../scripts/package-exe.mjs) → [`scripts/build-installer.mjs`](../scripts/build-installer.mjs)）。

### 核心架构与工作原理
1. **纯净应用目录组装（`package-exe.mjs`）**：
   - 复制 Electron 35 运行时并重命名为 `Lucent.exe`；
   - 通过 [`scripts/embed-exe-icon.py`](../scripts/embed-exe-icon.py) 将 7 档尺寸的 `lucent.ico` 原生写入 `Lucent.exe` PE 资源；
   - 仅打包编译后的 `out/`、`assets/icons/`、`mcp/` 以及主进程动态依赖的 17 个最小运行时包（`@mozilla/readability`、`linkedom`、`turndown` 及其依赖树），**零用户数据、零开发依赖**；
   - 动态读取根目录 `package.json` 的 `version` 写入内部 `resources/app/package.json`。
2. **68KB 零依赖原生自解压引导壳（[`scripts/installer-stub.cs`](../scripts/installer-stub.cs)）**：
   - 使用 Windows 内置 `.NET Framework 4.x` `csc.exe` 编译，呈现 Obsidian-Glass 风格无边框高分屏预加载条；
   - 将压缩后的 `payload.zip` 追加到引导壳 EXE 尾部并写入自定义尾部索引魔数，组装成单个可分发文件 `release/Lucent-Browser-Setup-<version>.exe`；
   - 双击后静默解压至临时目录并启动 `Lucent.exe --installer --payload-dir=... --ready-file=... --setup-exe=...`，同时**对转发参数中的含空格路径自动加引号转义**（保障 `--auto-update --install-dir="...\Lucent Browser"` 无损传递）；
   - 等待 Electron Liquid Glass 安装向导发出 `.installer-ready` 信号后平滑隐藏引导窗；待安装向导退出后，由 C# 进程循环彻底清理临时目录，**保证 0 残留临时文件夹**。
3. **Liquid Glass 安装与卸载向导（[`installer-engine.ts`](../src/main/installer/installer-engine.ts) + [`installer-main.tsx`](../src/renderer/installer-main.tsx)）**：
   - 支持自定义安装目录（默认 `%LOCALAPPDATA%\Programs\Lucent Browser`）、磁盘空间检测、旧版升级自动识别、桌面/开始菜单快捷方式、开机自启与一键安装全局 Agent Skill；
   - 写入 Windows 标准注册表项（`Uninstall\LucentBrowser`、`App Paths\Lucent.exe`、`StartMenuInternet\LucentBrowser`、`LucentHTML` 协议注册），支持从系统「设置 → 应用」直接调起配套 Liquid Glass 卸载程序（可选是否保留用户个人数据）。

---

## 2. macOS 原生适配与 `.app` / `.dmg` 打包

构建入口：`pnpm run package:mac`（需在 macOS 运行，或由 GitHub Actions `macos-15` / `macos-15-intel` 自动编译）。

### 平台原生适配清单
- **应用图标**：通过 [`scripts/build-icns.py`](../scripts/build-icns.py) 生成 10-chunk 原生苹果图标 `assets/icons/lucent.icns`（兼容 Retina 16–1024px）。
- **系统原生菜单与快捷键**：[`src/main/index.ts`](../src/main/index.ts) 注册完整 macOS `ApplicationMenu`（使 `⌘C/V/X/A/Z/T/W/Q/R/F/B/,` 在网页与输入框原生生效）、监听 `open-url` 外链唤起、`activate` 点击 Dock 恢复窗口、设置 18px 菜单栏托盘图标与 Dock 图标。
- **窗口红绿灯融合**：主窗口使用 `titleBarStyle: 'hiddenInset'`，`TopBar.tsx` / `SpacesOverview.tsx` / `TabDeckView.tsx` 在 `darwin` 平台自动让出左侧 `76px` 红绿灯区域并隐藏 Windows 三键。
- **DMG 打包（[`scripts/package-mac.mjs`](../scripts/package-mac.mjs)）**：
  - 生成完整 `Info.plist`（含 `http/https` URL Schemes、HTML 文档关联与高分屏声明）；
  - 执行 `codesign --force --deep --sign -` 临时签名确保 Apple Silicon 顺利启动；
  - 输出 `release/Lucent-Browser-<version>-mac-<arm64|x64>.dmg`，镜像内同时提供：
    1. `Lucent Browser.app`（支持直接拖入 `/Applications`）；
    2. `安装向导 · Install Lucent.app`（一键启动 Liquid Glass 图形安装向导，配置开机登录项与 AI Skill）；
    3. `/Applications` 快捷替身。

---

## 3. 应用内自动检测更新与一键无损升级

### 实现模块
- **版本单一事实源**：[`src/shared/version.ts`](../src/shared/version.ts)（`LUCENT_APP_VERSION`、`DEFAULT_GITHUB_UPDATE_REPO = 'wenhpoe/lucent-browser'`）与 [`package.json`](../package.json)（`version`）。
- **核心更新引擎**：[`src/main/updater/auto-updater.ts`](../src/main/updater/auto-updater.ts)（`LucentAutoUpdater`）。
- **IPC 通道**：`UPDATE_GET_STATE`、`UPDATE_CHECK`、`UPDATE_DOWNLOAD`、`UPDATE_CANCEL_DOWNLOAD`、`UPDATE_INSTALL`、`UPDATE_STATE_UPDATED`。
- **界面入口**：
  - 顶栏 [`TopBar.tsx`](../src/renderer/chrome/TopBar.tsx)：检测到新版本或下载完成时显示翠绿呼吸胶囊，点击直达 `lucent://settings#updates`；
  - 设置页 [`SettingsPage.tsx`](../src/renderer/pages/SettingsPage.tsx) → **「软件更新」**：版本信息、手动检测、更新日志、实时网速与百分比流光进度条、取消下载、一键重启安装、自定义 GitHub 仓库与自动检测/测试版开关。

### 自动升级全链路流程
```text
1. 启动 10 秒后后台静默请求 https://api.github.com/repos/<owner>/<repo>/releases/latest
   （若开启测试版则请求 /releases?per_page=10 取最新非 draft 版本）
2. SemVer 语义化对比 latestVersion > currentVersion
3. 按平台与架构自动匹配 Release 附件：
   - Windows x64      → *setup*.exe（回退 *.exe）
   - macOS arm64      → *arm64*.dmg（回退 *universal*.dmg / *.dmg）
   - macOS x64        → *x64*.dmg（回退 *universal*.dmg / *.dmg）
4. 流式下载至系统临时目录 <tmpdir>/LucentUpdates/<assetName>.part（完成后原子重命名，再次检测命中同大小缓存可免重下）
5. 用户点击「立即重启并自动安装」：
   - Windows：以 detached 模式启动下载好的 Setup.exe --auto-update --install-dir=<当前安装目录>，主进程随后优雅退出；
              新安装向导自动等待旧进程释放文件句柄 -> 无损覆盖程序文件 -> 自动重启新版 Lucent！
   - macOS：自动执行 hdiutil attach 静默挂载 .dmg -> 调用镜像内 Lucent --installer --auto-update --payload-dir=... --install-dir=...
            -> 替换现有 .app 并自动重启新版！
```

> **数据 100% 保留保证**：升级过程仅覆盖程序二进制安装目录，**绝不触碰**用户数据目录（Windows `%APPDATA%\lucent-browser` / macOS `~/Library/Application Support/lucent-browser`），所有已打开标签页、分组、书签、历史、加密密码库与 AI 设置均完好无损。

---

## 4. GitHub Actions 双平台自动发布流水线

工作流文件：[`.github/workflows/release.yml`](../.github/workflows/release.yml)

- **触发条件**：推送任意 `v*` 标签（`push: tags: ['v*']`）或在 GitHub Actions 手动点击 `workflow_dispatch`。
- **并行构建矩阵（统一使用 `pnpm 11` + Node 22）**：
  - `build-windows`（`windows-latest`）：`typecheck` → `pnpm run package:installer` → 上传 `Lucent-Browser-Setup-*.exe`；
  - `build-macos`（`macos-15` Apple Silicon + `macos-15-intel` Intel）：`typecheck` → `pnpm run package:mac` → 上传 `Lucent-Browser-*-mac-arm64.dmg` 与 `Lucent-Browser-*-mac-x64.dmg`。
- **自动发布 Release（`publish-release`）**：
  - 汇总全部双平台安装包，使用 `softprops/action-gh-release@v2`（`permissions: contents: write`）自动生成 Release Notes 并发布为正式（或带 `-` 预发布）GitHub Release。

---

## 5. 后续发版标准操作流程（SOP）

当你在本机开发完新功能、希望所有其他电脑上的 Lucent 浏览器都能自动检测到新版并一键更新时，按以下 4 步执行即可：

1. **同步递增版本号**（两处保持完全一致，例如从 `1.0.0` 改为 `1.0.1`）：
   - [`package.json`](../package.json) → `"version": "1.0.1"`
   - [`src/shared/version.ts`](../src/shared/version.ts) → `export const LUCENT_APP_VERSION = '1.0.1'`
2. **本地类型检查确认无误**：
   ```bash
   pnpm run typecheck
   ```
3. **提交代码并推送版本标签**：
   ```bash
   git add .
   git commit -m "release: v1.0.1"
   git tag -a v1.0.1 -m "Lucent Browser v1.0.1"
   git push origin main --tags
   ```
   > 如需发布测试版（仅开启「接收预发布测试版」的设备可见），打带连字符的标签即可，如 `v1.1.0-beta.1`。
4. **等待云端自动发版（约 2–3 分钟）**：
   - 打开 `https://github.com/wenhpoe/lucent-browser/actions` 查看构建进度；
   - 完成后在 `https://github.com/wenhpoe/lucent-browser/releases` 即可看到新版 Windows `.exe` 与 macOS `.dmg`；
   - 其他电脑上的 Lucent 浏览器重启后会自动发现新版（或在「设置 → 软件更新」手动点击**立即检查更新**），一键完成无损升级。
