# Lucent Browser · GitHub 端到端加密云同步与 Android 原生端技术规范（v1.3.0）

> 本文档完整沉淀 **Lucent Browser** 从 `v1.2.4` 起建立的 **GitHub 账号登录 + Mode A 端到端加密（E2EE）多端同步与静默跨端传标签协议**，以及 `v1.3.0` 上线的 **Android 纯原生客户端（Kotlin + Jetpack Compose + System Chromium WebView）** 的架构、跨端加解密位级互通规范与永久签名发布体系。

---

## 1. 架构总览：零中转服务器私有云设计

Lucent 坚持 **Local-First 与零自建服务器托管**：所有多端同步与隔空传标签均以用户**自己的 GitHub 私有仓库（`<username>/lucent-browser-sync`）**作为持久化存储媒介，并在客户端本地完成全量端到端加密后传输。

```text
┌───────────────────────────┐            ┌───────────────────────────┐
│  Desktop A (Win / macOS)  │            │  Desktop B / Android APK  │
│  src/main/sync/           │            │  android/.../sync/        │
│  cloud-sync.ts            │            │  CryptoEngine + GithubSync│
│  PBKDF2 120k + AES-256-GCM│            │  PBKDF2 120k + AES-256-GCM│
└─────────────┬─────────────┘            └─────────────┬─────────────┘
              │  HTTPS + Bearer Token                  │  HTTPS + Bearer Token
              │  (仅上传密文 JSON Envelope)             │  (ETag / If-None-Match 304)
              ▼                                        ▼
     ┌──────────────────────────────────────────────────────────┐
     │   GitHub Private Repo: <login>/lucent-browser-sync       │
     │   ├── profile/data.enc.json      (书签/密码库/工作流等)   │
     │   ├── profile/settings.enc.json  (可移植浏览器设置)       │
     │   ├── devices/<deviceId>.enc.json(各设备活跃标签与分组)   │
     │   └── handoff/<targetId>/<id>.enc.json (隔空传标签收件箱) │
     └──────────────────────────────────────────────────────────┘
```

---

## 2. GitHub 账号登录与私有仓库初始化

支持两种零门槛登录方式（桌面端均位于 `lucent://settings` 顶部「账号与云同步」Tab、`PowerHub #sync` 及应用主菜单）：

1. **GitHub OAuth Device Flow（设备码一键授权）**：
   - 若配置了 OAuth App Client ID（环境变量 `LUCENT_GITHUB_OAUTH_CLIENT_ID` 或同步设置中填写），发起 `POST https://github.com/login/device/code`（Scope: `repo read:user`）；
   - 自动复制 8 位 `user_code` 并打开 `https://github.com/login/device`，后台按 `interval` 轮询换取 `access_token`。
2. **GitHub Personal Access Token（PAT，默认开箱即用，支持桌面端与 Android 端）**：
   - 支持经典 Token（勾选 `repo`）或 Fine-grained Token（目标仓库 Contents 读写权限）；
   - 登录后调用 `GET /user` 获取头像、昵称与用户名，并自动检测 `<login>/lucent-browser-sync` 是否存在；
   - 若仓库不存在，自动调用 `POST /user/repos` 创建 **`private: true`** 的私有仓库并写入初始化 README。
3. **本地凭据安全落盘**：
   - 桌面端：`lucent-cloud-sync-config.json` 中 `githubToken`、`passphrase`、`webdavPassword` 均经系统 `safeStorage`（或无 Keychain 环境的机器派生 `scrypt` AES-256-GCM 密钥）加密；
   - Android 端：经 Android 加密存储落盘，严禁明文写入公共外置存储。

---

## 3. Mode A 严格端到端加密（E2EE）位级互通规范

**铁律**：桌面端（Node.js `crypto`）与 Android 端（JVM `javax.crypto`）必须保证**位级 100% 互通**，任何一端加密的密文均可被另一端无损解密。

### 3.1 密码学原语与参数

| 参数 | 规范值 | 说明 |
| :--- | :--- | :--- |
| 密钥派生算法（KDF） | `PBKDF2-HMAC-SHA256` | Node.js `pbkdf2Sync(..., 'sha256')` ↔ JVM `PBKDF2WithHmacSHA256` |
| 迭代次数 | `120,000` | 兼顾离线暴力破解抗性与手机端 `<80ms` 解密响应 |
| 密钥长度 | `32 bytes`（256-bit） | AES-256 对称密钥 |
| 随机盐（`salt`） | `16 bytes`（每次加密全新生成） | Base64 编码存入信封 |
| 随机初始向量（`iv`） | `12 bytes`（96-bit GCM 标准） | Base64 编码存入信封 |
| 对称认证加密 | `AES-256-GCM` | Node.js `aes-256-gcm` ↔ JVM `AES/GCM/NoPadding`（`tagLength = 128 bit`） |
| 认证标签（`tag`） | `16 bytes`（128-bit） | Base64 独立字段存储 |

> **JVM 与 Node.js 互操作关键细节**：
> Node.js `cipher.getAuthTag()` 返回独立的 16 字节 `tag`，而 JVM `Cipher("AES/GCM/NoPadding").doFinal()` 默认输出/输入为 `ciphertext || tag` 拼接数组。
> 因此 Android 端 [`CryptoEngine.kt`](../android/app/src/main/java/com/lucent/browser/sync/CryptoEngine.kt) 加密时将末尾 16 字节拆出作为 `tag`，解密时先按 `ciphertext + tag` 拼接后再交给 `Cipher.doFinal()`。该互通性已由 [`CryptoSyncInteropTest.kt`](../android/app/src/test/java/com/lucent/browser/CryptoSyncInteropTest.kt) 覆盖自动化单测验证。

### 3.2 统一加密信封结构（`EncryptedEnvelope`）

仓库中每一个 `.enc.json` 文件均严格遵循此 JSON 结构（**严禁在信封外携带任何网页标题、URL、用户名或分组名明文**）：

```json
{
  "v": 1,
  "algo": "aes-256-gcm",
  "salt": "<base64 16 bytes>",
  "iv": "<base64 12 bytes>",
  "tag": "<base64 16 bytes>",
  "ciphertext": "<base64 UTF-8 JSON payload>",
  "updatedAt": 1796980000000
}
```

---

## 4. 私有仓库目录拓扑与冲突合并策略

| 仓库路径 | 载荷内容 | 合并与同步策略 |
| :--- | :--- | :--- |
| `profile/data.enc.json` | 书签、自动填充资料、AI 工作流、Page Mods、AI Watch、账号容器、RSS 源、加密密码库可移植导出的 CSV/JSON | 基于元素 `id` + `updatedAt/createdAt` 的 LWW（Last-Write-Wins）无损双向合并，不覆盖新增条目 |
| `profile/settings.enc.json` | **可移植设置子集**（见下节边界） | 基于 `localSettingsUpdatedAt` 与远端 `updatedAt` 对比，按最新修改方向覆盖同步 |
| `devices/<deviceId>.enc.json` | 单台设备的在线心跳与完整会话快照（`spaces`、`tabGroups` 含颜色/折叠态、`tabs` 含标题/URL/所属分组/固定态、`platform`: `win32\|darwin\|linux\|android`） | 每台设备只写自己的 `<deviceId>.enc.json`，**彻底避免多设备并发写冲突**；变更经 SHA-1 指纹去重 + 防抖后增量推送 |
| `handoff/<targetDeviceId>/<handoffId>.enc.json` | 源设备发送给目标设备的标签/分组集合（`sourceDeviceName`、`spaceName`、`tabGroups`、`tabs`、`createdAt`） | 队列消费模型：目标设备收到并成功导入后自动删除云端投递文件，并本地记录 `consumedHandoffIds` 防重放 |

### 4.1 可移植设置 vs 本机专属设置边界

为防止在一台电脑改了配置把另一台电脑的显卡、代理或本机路径搞乱，`getPortableSettingsSnapshot()` 与 `applySyncedPortableSettings()` 严格隔离两类配置：

- **自动跨端同步（可移植）**：主题配色（`theme`）、UI 定制工作室布局（`uiCustomization`）、搜索引擎、AI 路由配置与大模型参数、双语翻译引擎偏好、广告护盾开关与规则、隐私护盾策略、鼠标手势偏好、外观与新标签页布局。
- **绝不同步（本机专属保留）**：无 GPU / 图形渲染档位（`graphicsMode`）、本机代理端口与规则、本机 MCP 监听端口与随机 Bearer Token、本地下载目录路径、本机窗口几何位置与自启状态、本机 `deviceId` / `deviceName`。

---

## 5. 零配额静默跨设备传标签（Handoff）协议

满足用户需求：**“在设备 1 一键把所有标签页和分组发给设备 2，设备 2 自动静默新建空间直接打开，且分组颜色/折叠态全部保留、不卡顿。”**

1. **发送端（设备 1）**：
   - 在「账号与云同步」中选择任意已在线设备（Windows / macOS / Android），可选**发送当前空间全部标签**、**发送全部分组与全部空间**、或**仅发送当前活跃标签**；
   - 将包含完整 `tabGroups`（`id / name / color / collapsed`）与 `tabs`（`url / title / groupId / isPinned`）的 `TabHandoffPayload` 用共享同步口令加密，写入 `handoff/<targetDeviceId>/<id>.enc.json`。
2. **接收端零配额轮询（设备 2）**：
   - 默认每 `15s`（可配置）对 `GET /repos/<owner>/<repo>/contents/handoff/<myDeviceId>` 携带上一次响应的 **`If-None-Match: <ETag>`**；
   - 无新消息时 GitHub 返回 **`HTTP 304 Not Modified`**——**不消耗 GitHub API 速率配额，且几乎零流量**；
   - 仅当返回 `200 OK` 发现新 `.enc.json` 文件时，才拉取、本地 AES-256-GCM 解密并执行消费。
3. **静默新建空间 + 零内存冲击落地（`BrowserManager.importSyncedSession`）**：
   - 自动新建以「来源设备名 + 空间名」命名的独立工作空间，**不强行切换焦点打断用户当前页面**；
   - 1:1 还原全部多色标签分组（名称、8 色令牌、折叠/展开状态）与标签顺序；
   - **所有导入的外部网页标签默认设为休眠状态（`hibernated: true`）**，即使一次接收 80+ 标签页也仅增加极小元数据内存，点击任意标签瞬间热加载恢复；
   - 桌面端右上角弹出静默完成提示（附一键「立即切往该空间」按钮），并在消费成功后删除云端信箱文件。
4. **主动拉取模式（Pull）**：
   - 无需设备 1 当场点“发送”，在设备 2 的设备列表中可直接展开任意其他设备的实时 `devices/<id>.enc.json` 快照，一键「拉取全部标签与分组到本机」。

---

## 6. Lucent Browser for Android 原生端架构（`android/`）

位于仓库根目录 [`android/`](../android/)，采用 **纯原生 Android 工程**（Gradle 8.11 + AGP 8.7 + Kotlin 2.0.21 + Jetpack Compose BOM + Material 3），无任何 Electron / Cordova / React Native 运行时负担。

### 6.1 模块目录拓扑

```text
android/app/src/main/java/com/lucent/browser/
├── MainActivity.kt              # Edge-to-Edge 沉浸状态栏、外部 http/https Intent 接管、返回键拦截
├── data/
│   ├── Models.kt                # 与桌面端 v1.2.4 对齐的数据模型（Tab/Group/Space/Envelope/Handoff/AiConfig）
│   ├── LocalStore.kt            # 持久化会话、书签、同步配置、加密密码库与已消费 Handoff 记录
│   ├── VisitStore.kt            # 分账号记录最近 500 个不同网址，保存在本机 noBackupFilesDir
│   ├── FileTransfer.kt          # Android 10 起由 WorkManager 管理公开文件下载，带 Cookie 的下载走系统下载管理器
│   └── AdBlocker.kt             # 高速域名与 URL 规则级广告拦截器（拦截 WebView shouldInterceptRequest）
├── sync/
│   ├── CryptoEngine.kt          # 位级兼容桌面端 PBKDF2 120k + AES-256-GCM 引擎与 Vault CSV 解析器
│   └── GithubSyncEngine.kt      # GitHub PAT 登录、私有仓库初始化、ETag 304 轮询、设备快照推送与双向 Handoff
├── ai/
│   └── AiClient.kt              # DeepSeek / OpenAI 兼容流式对话客户端与移动网页双语对照翻译器
├── webview/
│   └── WebViewPool.kt           # 系统 Chromium WebView 实例池（活跃上限裁剪 + 后台标签自动回收防 OOM）
├── update/
│   ├── UpdateSession.kt         # 检查结果、下载状态和更新提醒
│   ├── ApkDownloadWorker.kt     # 独立的安装包下载与恢复任务
│   └── UpdateInstaller.kt       # 授权入口和系统安装 Intent
├── state/
│   └── BrowserViewModel.kt      # 单向状态流（StateFlow）统一编排标签、分组、隐私模式、同步与 AI 状态
└── ui/
    ├── Theme.kt                 # 移动端 Optical Glass 2.0 四套丝绸主题（与桌面端同源色值）
    ├── BrowserScreen.kt         # 原生页面、面板、系统返回键和 WebView 宿主
    ├── Navigation.kt            # 管理页面栈、资料库分类与临时面板
    ├── HomePage.kt / Omnibox.kt # 单一搜索入口、本机建议、跨设备继续浏览与底部地址栏
    ├── TabDeckSheet.kt          # 空间、分组、搜索、卡片与列表、关闭撤销
    ├── LibraryPage.kt           # 书签、本机历史、下载及最近关闭的标签
    ├── Devices.kt               # 设备列表、恢复远端分组、选择发送范围和接收设备
    ├── SyncCenterSheet.kt       # GitHub 登录、同步口令、自动接收与密码库
    ├── AiDrawerSheet.kt         # 模型配置、总结、追问与双语对照翻译入口
    ├── MenuSettingsSheet.kt     # 网页查找、阅读模式、分享、打印、桌面版 UA 与缩放
    ├── SettingsPage.kt          # 主题、首页快捷方式、工具栏、搜索与隐私偏好
    └── AboutPage.kt / UpgradeSheet.kt  # 版本信息、手动检查和更新面板
```

### 6.2 桌面 ↔ 安卓跨端联调清单

- **双向互通能力**：
  - 电脑端 `CloudSyncCenter.tsx` 已识别 `platform: 'android'` 并展示专属 `Smartphone` 图标；
  - 手机端登录后自动注册为在线设备，电脑可将当前标签或整组标签一键发送到手机（手机自动新建分组静默接收）；
  - 手机端在网页工具、标签管理和设备页选择接收设备，支持当前网页、当前分组、当前空间和全部空间。空白标签不会计入预览或发送内容。
- **APK 永久签名与 CI 流水线**：
  - 本地验证与 PR 检查：[`.github/workflows/android-ci.yml`](../.github/workflows/android-ci.yml)（运行 `./gradlew testDebugUnitTest` 验证 `CryptoSyncInteropTest` 互通单测并构建 Debug APK）；
  - [发布工作流](../.github/workflows/release.yml) 用正式签名构建 `Lucent-Browser-<version>-android.apk`，[清单脚本](../scripts/release-manifest.mjs) 校验大小并写入 SHA-256。
  - 覆盖升级需沿用正式版包名、签名并提升版本号。没有正式密钥的本地 Release 构建使用开发签名，无法覆盖官方签名版本。

### 6.3 Android 应用更新

- 正式版可在「设置 → 关于 Lucent」检查更新或关闭启动检查。自动检查每 24 小时最多一次，失败时不弹窗。稍后提醒会推迟该版本 24 小时，跳过版本只影响自动提醒。
- 客户端从 [GitHub Releases](https://github.com/wenhpoe/lucent-browser/releases) 读取稳定版 `latest.json`。旧清单缺少摘要或清单暂不可用时，回退到公开发布 API。查询和下载不使用浏览器账号或网页 Cookie。
- 用户点「立即更新」后，WorkManager 下载到应用私有缓存。暂停后可继续，下载进度按实际文件字节显示。再次启动时恢复未完成的更新。更新偏好和选中的版本保存在本机 `noBackupFilesDir/app-updates.json`，不参与同步。
- 客户端核对文件大小、摘要、包名、版本号和签名。校验失败会删除异常文件。首次安装可能需要在 Android 设置中允许 Lucent 安装未知应用。返回后仍需点「继续安装」，客户端复核安装包并通过只读内容 URI 交给系统。系统负责最后确认。
- Debug 包名带 `.debug`，只支持手动查询，不声明安装权限。
