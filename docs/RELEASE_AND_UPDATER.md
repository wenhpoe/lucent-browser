# Lucent Browser · 四平台打包、零限流自动更新、官网部署与发版 SOP（v1.3.0）

> 本文档完整沉淀 **Lucent Browser v1.3.0** 的四平台自动化构建矩阵（**Windows `.exe` / macOS `arm64.dmg` / macOS `x64.dmg` / Android 永久签名 `.apk`**）、**零 GitHub API 配额消耗的自动更新引擎**、**GitHub Pages 官方落地页**以及一键发版标准 SOP。

---

## 1. 四平台构建产物矩阵

| 平台 | 构建命令 / CI Runner | 产物文件名 | 核心特性 |
| :--- | :--- | :--- | :--- |
| **Windows x64** | `pnpm run package:installer` (`windows-latest`) | `Lucent-Browser-Setup-<ver>.exe` (~130 MB) | 68KB `.NET 4.x` C# Liquid Glass 自解压单文件安装/升级/卸载程序，零第三方重型打包器 |
| **macOS Apple Silicon** | `LUCENT_MAC_ARCH=arm64 pnpm run package:mac` (`macos-15-intel` 交叉打包) | `Lucent-Browser-<ver>-mac-arm64.dmg` (~116 MB) | 原生 Electron `39.8.10` arm64 `.app`、10-chunk `lucent.icns`、inside-out 签名、含图形安装向导与 `hdiutil` 重试保护 |
| **macOS Intel x64** | `pnpm run package:mac` (`macos-15-intel`) | `Lucent-Browser-<ver>-mac-x64.dmg` (~121 MB) | 同上 x64 架构镜像 |
| **Android 8.0+ (API 26+)** | `./gradlew testDebugUnitTest assembleRelease` (`ubuntu-latest`) | `Lucent-Browser-<ver>-android.apk` (~11.1 MB) | 纯原生 Kotlin/Jetpack Compose + System Chromium WebView，使用 GitHub Secrets 永久 RSA-2048 Keystore 签名，支持覆盖无损升级 |

---

## 2. Windows & macOS 安装包核心机制

### 2.1 Windows 单文件 Liquid Glass 安装程序
1. **纯净组装（[`scripts/package-exe.mjs`](../scripts/package-exe.mjs)）**：复制 Electron `39.8.10` 运行时并重命名为 `Lucent.exe`；写入 7 档 `lucent.ico` 与 PE 产品元数据（任务管理器进程名显示 `Lucent`）；仅打入编译产物 `out/`、`assets/icons/`、`mcp/` 与最小主进程动态依赖树，**零用户数据、零开发依赖**。
2. **68KB 自解压引导壳（[`scripts/installer-stub.cs`](../scripts/installer-stub.cs)）**：由系统自带 `.NET 4.x csc.exe` 编译，追加压缩 `payload.zip` 与尾部索引魔数；启动时对含空格路径自动引号转义，等待 `.installer-ready` 后平滑隐藏，退出后彻底清理临时目录保证 0 残留。
3. **Liquid Glass 安装/卸载向导（[`installer-engine.ts`](../src/main/installer/installer-engine.ts)）**：支持自定义目录、旧版无损覆盖升级、桌面/开始菜单快捷方式、开机自启、一键注册全局 Agent Skill 与标准 Windows 注册表卸载入口。

### 2.2 macOS 原生 `.app` / `.dmg`
- **Electron 39.8.10 + Metal 稳定优化**：彻底解决 macOS Tahoe / MacBook Air 冻结卡顿；
- **交叉打包（`LUCENT_MAC_ARCH=arm64`）**：CI 统一在稳定可用的 `macos-15-intel` 上分别构建 `x64` 与 `arm64` 两套原生 Electron 运行时 DMG；
- **Inside-Out 签名与 `hdiutil` 重试**：先签内部 Framework/Helper 再签主 `.app`，并对云端偶发 `Resource busy` 实施自动退避重试。

### 2.3 Android 永久签名与 CI 流水线
- **单元测试门禁（[`.github/workflows/android-ci.yml`](../.github/workflows/android-ci.yml)）**：每次推送 `android/**` 自动运行 `./gradlew testDebugUnitTest`，验证 `CryptoSyncInteropTest` 桌面↔安卓 E2EE 位级加解密互通；
- **永久签名发布（`.github/workflows/release.yml` → `build-android`）**：
  - 从 GitHub Repository Secrets 读取 `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASS`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASS`；
  - 在 shell 步骤通过 `env:` 检查密钥是否存在并解码为临时 `.jks`（严禁在 `steps[].if` 中直接引用 `secrets.*`），同时通过环境变量 `LUCENT_VERSION_NAME` 注入当前发版版本号并自动计算递增 `versionCode = major*10000 + minor*100 + patch`；
  - 产出 `Lucent-Browser-<ver>-android.apk` 上传至同一 GitHub Release。

---

## 3. 零限流应用内自动更新体系（`v1.2.2+`）

为彻底消灭此前未认证请求 `api.github.com` 导致的 `HTTP 403: API rate limit exceeded`，Lucent 建立了 **三通道零 API 配额静态清单更新机制**（[`src/main/updater/auto-updater.ts`](../src/main/updater/auto-updater.ts)）：

### 3.1 清单生成与双源发布
在 `.github/workflows/release.yml` 的 `publish-release` 阶段，脚本自动汇总全部四平台附件名称、精确字节大小、下载直链、版本号与更新日志，生成标准化 `latest.json`，并同时发布到：
1. **通道 1（首选 · GitHub Release CDN）**：`https://github.com/wenhpoe/lucent-browser/releases/latest/download/latest.json`
2. **通道 2（备份 · GitHub Pages）**：`https://wenhpoe.github.io/lucent-browser/latest.json`（由 `pages.yml` 自动同步或随发版刷新）
3. **通道 3（最终兜底）**：解析 `https://github.com/wenhpoe/lucent-browser/releases/latest` 的 302 HTML 重定向标签与资产列表（仅在自定义开启测试版且静态源不可用时才回退 API）。

> **结果**：日常百万次检查更新消耗 **0 次 GitHub REST API 配额**，再也不会遇到 `403 rate limit`。

### 3.2 应用内无损覆盖升级链路
1. 启动 10 秒后后台静默检查更新（或在 `lucent://settings#updates` 手动点击检查）；
2. SemVer 语义对比发现新版后，顶栏浮现翠绿呼吸胶囊；
3. 按平台自动匹配附件并流式下载至 `<tmpdir>/LucentUpdates/<assetName>.part`（完成后原子重命名，支持命中缓存免重下）；
4. 点击「立即重启并自动安装」：
   - **Windows**：以 `detached` 启动 `Setup.exe --auto-update --install-dir=<当前安装目录>` 后优雅退出，安装向导等旧进程退出后无损覆盖程序并自动拉起新版；
   - **macOS**：静默 `hdiutil attach` 挂载 `.dmg` → 启动镜像内 `--auto-update` 替换 `.app` 并自动重启；
   - **数据 100% 保留保证**：绝不触碰用户数据目录（`%APPDATA%\lucent-browser` / `~/Library/Application Support/lucent-browser`）。

---

## 4. 官方落地页（GitHub Pages · `website/`）

- **访问地址**：`https://wenhpoe.github.io/lucent-browser/`
- **工作流**：[`.github/workflows/pages.yml`](../.github/workflows/pages.yml)（推送 `website/**`、触发新 Release 或手动触发时自动构建部署）。
- **核心设计特性**：
  - 1:1 复刻客户端 **Optical Glass 2.0** 质感与 4 套可切换丝绸主题（`alabaster / graphite / mist / sage`），编辑部式分栏排版，静态平滑光影彻底消除背景闪烁；
  - **自动平台识别下载**：`website/app.js` 实时拉取同源 `latest.json` 并根据 `navigator.userAgent` 自动将主下载按钮匹配为 **Windows `.exe` / macOS Apple Silicon / macOS Intel / Android `.apk`**，底部同时提供全平台安装包一览；
  - **Commit Hash 自动清缓存**：`pages.yml` 部署时自动为 `styles.css` 与 `app.js` 附加当前提交短哈希查询参数（`?v=<sha>`），彻底避免浏览器强缓存导致旧样式错乱。

---

## 5. 四平台标准发版操作流程（SOP）

当完成功能开发与验证，准备向所有电脑与手机推送新版本时，严格执行以下 4 步：

1. **三处同步递增版本号**（例如从 `1.3.0` 升级至 `1.3.1`）：
   - [`package.json`](../package.json) → `"version": "1.3.1"`
   - [`src/shared/version.ts`](../src/shared/version.ts) → `export const LUCENT_APP_VERSION = '1.3.1'`
   - [`android/app/build.gradle.kts`](../android/app/build.gradle.kts) → 兜底默认 `?: "1.3.1"`（CI 也会自动注入 `LUCENT_VERSION_NAME`）
2. **本地与质量检查**：
   ```bash
   pnpm run typecheck
   ```
3. **提交并推送带注解版本标签**：
   ```bash
   git add .
   git commit -m "release(v1.3.1): <简明发版摘要>"
   git tag -a v1.3.1 -m "Lucent Browser v1.3.1"
   git push origin main --tags
   ```
4. **验证云端四平台发版结果（约 3–5 分钟）**：
   - 在 `https://github.com/wenhpoe/lucent-browser/actions` 确认 `build-windows`、`build-macos-arm64`、`build-macos-x64`、`build-android` 与 `publish-release` 全部变绿；
   - 验证 Release 附件齐全（`.exe` + `arm64.dmg` + `x64.dmg` + `.apk` + `latest.json`）；
   - 验证 `https://github.com/wenhpoe/lucent-browser/releases/latest/download/latest.json` 与 `https://wenhpoe.github.io/lucent-browser/latest.json` 均返回 HTTP 200 且指向新版本号。
