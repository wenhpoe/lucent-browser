# Lucent Browser · MCP 服务与 Ego-Lite AI 接管指南（v1.10.3 · 35 工具）

> Lucent 内置原生 **Model Context Protocol（MCP）服务器**（当前工作区提供 **35 个工具**）与 **Ego-Lite 风格代码驱动 CLI**，让 Antigravity、Claude Code、Cursor、Codex 等外部 AI 助手可以在**后台独立 AI 任务空间**中操作真实浏览器——共享你的登录态、支持增量差量 `@N` 快照、Set-of-Mark 视觉标注、敏感操作保护盾与实时虚拟光标接管 HUD，且**绝不抢占你当前正在浏览的标签页和焦点**。

---

## 1. 架构与传输协议

| 组件 | 路径 | 职责 |
| :--- | :--- | :--- |
| 本地 MCP 服务器 | [`src/main/mcp/mcp-server.ts`](../src/main/mcp/mcp-server.ts) | 仅绑定 `127.0.0.1`（默认端口 `19388`），支持标准 MCP Streamable HTTP（`/mcp`，兼容 `2025-03-26` / `2024-11-05`）与 REST（`/api/call`、`/health`）；已配置 **`keepAliveTimeout = 65s` / `headersTimeout = 66s`** 彻底消除长思考间隔下的 `ECONNRESET` |
| AI 工具运行时 | [`src/main/mcp/agent-runtime.ts`](../src/main/mcp/agent-runtime.ts) | 实现全部 **35 个**浏览器操控工具、后台空间隔离、静默截屏与 SoM 标注、敏感操作保护盾（`guardPausedSpaces`）、CDP 抓包/Mock/设备模拟、Ego 实时接管 HUD |
| 增量 `@N` 快照引擎 | [`src/main/mcp/snapshot-engine.ts`](../src/main/mcp/snapshot-engine.ts) | 生成极省 Token 的 `@N` 交互语义树，支持 **`diff: true`（增量差量模式，大幅省 Token）**与 **`viewportOnly: true`**，穿透 Shadow DOM 与同源 iframe，自动遮蔽密码框明文 |
| 零依赖 stdio 桥接器 | [`mcp/lucent-mcp.mjs`](../mcp/lucent-mcp.mjs) | 供各类支持 stdio MCP 的客户端直接拉起；自动发现本机 `mcp-connection.json`，**改端口或重置密钥无需改客户端配置** |
| Ego-Lite 代码驱动 CLI | [`mcp/lucent-cli.mjs`](../mcp/lucent-cli.mjs) | 支持 `status` / `diagnose` / `click` / `fill` / `screenshot` / `run`，单次脚本串联多步异步流程，显著减少模型来回轮次 |
| Agent Skill 模板 | [`mcp/skill/SKILL.md`](../mcp/skill/SKILL.md) | 可在「设置 → MCP 与 AI 接管」一键安装至 `~/.agents/skills/lucent-browser/SKILL.md` |

---

## 2. 三种客户端接入方式对比与选型建议

| 接入方式 | 工作原理 | 核心优势 | 适用场景 | 推荐度 |
| :--- | :--- | :--- | :--- | :---: |
| **1. MCP stdio（推荐）** | 客户端通过 `node mcp/lucent-mcp.mjs` 启动本地桥接进程，桥接器自动读取 `mcp-connection.json` 与 Lucent 通信 | 零维护（换端口、重置密钥无需改配置）；按本机权限提供最多 35 个 MCP 工具；兼容几乎所有 AI IDE / CLI | **日常主力首选**：Antigravity、Claude Code、Cursor、Codex、Cline | **首选推荐** |
| **2. Streamable HTTP** | 客户端直连 `http://127.0.0.1:19388/mcp` 并附带 `Authorization: Bearer <Token>` | 无需在客户端环境启动 Node 子进程；已优化 65s Keep-Alive 防断连；跨语言/容器/沙箱工具易直连 | 仅支持 HTTP MCP、无法跑本地 Node 命令、或需要容器/跨环境直连时 | 备选 |
| **3. Ego 风格 CLI / Skill** | AI 在终端通过 `node mcp/lucent-cli.mjs run` 一次性执行整段异步 JS 自动化脚本 | 多步复杂操作合并为单轮工具调用，极度省 Token、执行速度极快 | 批量采集、重复表单填充、多页巡检等长链条自动化任务（可与方式 1 并存） | 进阶提效 |

> **最佳实践组合**：日常配置 **MCP stdio** 即可覆盖 95% 交互式需求；同时在设置中一键安装 **Agent Skill**，让支持终端的 Agent 在遇到大批量多步任务时自动切用 Ego CLI 提速。

### 方式 A：标准 MCP stdio 配置示例

```json
{
  "mcpServers": {
    "lucent-browser": {
      "command": "node",
      "args": ["<Lucent安装目录或源码目录>/mcp/lucent-mcp.mjs"]
    }
  }
}
```

### 方式 B：Streamable HTTP 直连配置示例

```json
{
  "mcpServers": {
    "lucent-browser": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:19388/mcp",
      "headers": {
        "Authorization": "Bearer <在「设置 → MCP 与 AI 接管」一键复制>"
      }
    }
  }
}
```

### 方式 C：Ego-Lite CLI 多步脚本示例

```bash
node mcp/lucent-cli.mjs run <<'JS'
const { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 批量巡检', {
  url: 'https://github.com'
});
const snap = await lucent.snapshot(tabId, { viewportOnly: true });
const tables = await lucent.extractTable(tabId);
await lucent.completeTaskSpace(spaceId);
return { ok: true, snapLen: snap.length, tableCount: tables.tables.length };
JS
```

### 诊断与图片交付

使用 `node mcp/lucent-cli.mjs diagnose` 检查本地服务、发现文件、实际工具、后台空间、交互和图像。离线 stdio 会列出打包的工具定义，服务上线后发送 `notifications/tools/list_changed`。连接后以本机权限过滤的目录为准。

```bash
node mcp/lucent-cli.mjs fill <tabId> '#search' 'Lucent'
node mcp/lucent-cli.mjs click <tabId> '#submit' --native
node mcp/lucent-cli.mjs screenshot <tabId> --out page.jpg
node mcp/lucent-cli.mjs screenshot --chrome --out chrome.jpg
```

官方 CLI 截图由主进程保存，省略 `--out` 自动选址。MCP 截图默认只返回图像，传 `save: true` 或 JPEG、PNG 的绝对 `savePath` 才写文件。CSV 支持 `saveCsv: true` 或 `saveCsvPath`。PDF、HTML 与截图共用写入检查，E 盘和不可信卷禁止写入。同名文件另取新名，以返回路径为准。

软件操作仅在用户明确提出安装时使用。先用 `action=inspect` 检查 Blender，下载官网 Windows x64 便携 ZIP 后再按已完成下载的 id 提交 `action=install`。本机确认后用返回的 id 作为 operationId 查询 `action=status`。交互式安装包转人工。`action=verify` 会重新核对程序签名及版本。未完成前保留任务空间，交还控制权不代表同意安装。

截图结果包含实际像素宽高、字节数、视口、DPR 和坐标换算比例。截图及任务历史可能包含网页上的个人信息，请按需保存和分享。每次重新快照都会刷新引用，请使用最新结果里的引用。过期引用会返回 `STALE_REFERENCE`。

---

## 3. 安全边界与敏感操作保护盾

1. 服务仅绑定本机回环地址。访问密钥在本机设置中加密保存，运行期间的 `mcp-connection.json` 含连接凭据，不能复制到诊断报告或同步到其他设备。
2. **权限细粒度隔离**：`allowPersonalTabs` 默认可关闭（强制 AI 只能在独立任务空间活动）；密码输入框在 `@N` 快照中永远脱敏掩码。
3. **敏感操作保护盾（Sensitive Action Guard · `v1.2.3+`）**：
   - 当 AI 尝试点击或提交包含**支付、付款、下单、转账、删除、注销、清空、解绑、授权扣款**等高危语义按钮时，运行时会自动拦截并暂停空间（写入 `guardPausedSpaces`），弹出明确的风险确认提示；
   - 仅当用户在对话中明确确认后，AI 才可携带 **`bypassGuard: true`** 精准放行该保护盾暂停状态（且绝不削弱用户手动点击「接管」的人工锁权）。

---

## 4. 全部 35 个 MCP 工具完整参考清单

| 分类 | 工具名称 | 核心作用 |
| :--- | :--- | :--- |
| **任务空间（3）** | `lucent_list_spaces` | 列出全部工作空间、活跃状态、AI 空间标记、待人工介入标记与标签数 |
| | `lucent_use_or_create_task_space` | 复用或创建后台 AI 任务空间（默认继承登录态不抢焦点；`isolatedSession: true` 独立 Cookie 分区） |
| | `lucent_complete_task_space` | 关闭并释放 AI 空间内存（传 `keepHibernated: true` 可休眠保留） |
| **标签与导航（4）** | `lucent_list_tabs` | 列出标签页 ID、空间、标题、URL、加载与休眠状态 |
| | `lucent_open_tab` | 在后台空间打开 URL 并等待加载（支持 `enableObservability: true` 提前挂载抓包） |
| | `lucent_close_tab` | 关闭指定标签页 |
| | `lucent_navigate` | 跳转 URL，或执行 `back` / `forward` / `reload` |
| **感知与视觉（4）** | `lucent_snapshot` | 获取 `@N` 交互语义快照；**支持 `diff: true`（返回变化项，请重新获取需要操作的完整引用）与 `viewportOnly: true`** |
| | `lucent_read_page` | Readability + DOM 兜底提取干净 Markdown 正文 |
| | `lucent_screenshot` | 后台隐形截屏（不抢焦点）；**支持 `annotateRefs: true`（Set-of-Mark 自动给可交互元素贴 `@N` 彩色角标）** |
| | `lucent_extract_table` | **NEW** 自动提取网页内全部 `<table>` 与 ARIA 网格数据为结构化 JSON / Markdown / CSV |
| **核心交互（9）** | `lucent_click` | 按 `@N` / `text=` / `css=` / `(x,y)` 点击；**支持 `clickCount: 2`、`button: 'right'`、敏感操作保护盾与 `bypassGuard`** |
| | `lucent_fill` | 向输入框/富文本/下拉框安全填值；**支持 `useNativeType: true`（攻克复杂富文本/编辑器）** 与 `submit: true` |
| | `lucent_press_key` | 发送真实键盘按键与组合键（如 `Enter`、`Escape`、`Control+K`） |
| | `lucent_scroll` | 向上/向下/置顶/置底滚动页面或指定滚动容器 |
| | `lucent_hover` | **NEW** 悬停目标元素以展开悬浮下拉菜单、Tooltip 或 Hover 卡片 |
| | `lucent_drag_and_drop` | **NEW** 通过 CDP 原生指针轨迹将源元素平滑拖拽至目标元素或坐标（支持看板/排序/滑块） |
| | `lucent_handle_dialog` | **NEW** 预配置或处理网页原生 `alert` / `confirm` / `prompt` 弹窗（accept/dismiss + 输入文本） |
| | `lucent_batch_actions` | **NEW** 单次工具调用顺序执行多步操作（fill / click / hover / press_key / scroll / wait_for），大幅提速省 Token |
| | `lucent_wait_for` | 等待元素、文本、URL 匹配、固定延时；**新增 `networkIdleMs`（网络静默等待）与 `responseUrlContains`（等待指定接口返回）** |
| **文件与归档（6）** | `lucent_upload_file` | **NEW** 通过 CDP `DOM.setFileInputFiles` 直接向 `<input type="file">` 注入本地文件（无需弹出系统文件窗） |
| | `lucent_storage_plan` | 按用途和预计字节数读取本任务可用的内置卷、可用容量和推荐位置 |
| | `lucent_download` | 传入 tabId 和 HTTP(S) 直链，返回 operationId。同一任务重试时沿用 requestId。默认静默下载，preview=true 时在任务中等待点击开始 |
| | `lucent_downloads` | 仅查询本任务下载，传入 operationId 与 waitForComplete 等待特定文件。多个匹配项需提供标识 |
| | `lucent_software` | Windows x64 的 Blender 检测、安装请求、查询和复查。install 只接收本任务已完成的 downloadId，许可由本机用户决定 |
| | `lucent_save_page` | **NEW** 将页面导出为 PDF 或单文件 HTML 离线归档 |
| **网络与调试（5）** | `lucent_run_script` | 在页面上下文执行异步 JS（内置 `lucent.snapshot/click/fill/waitFor/text/sleep` 助手） |
| | `lucent_console_logs` | 抓取页面 Console 日志与未捕获 JS 异常 |
| | `lucent_network_logs` | 抓取 HTTP/HTTPS 网络请求与 X-Ray JSON 预览；传 `requestId` 读取完整响应体 |
| | `lucent_page_fetch` | **NEW** 在真实页面登录态与 Cookie 上下文中发起同源/鉴权 `fetch` 请求并返回 JSON/文本 |
| | `lucent_mock_route` | **NEW** 基于 CDP `Fetch.enable` 拦截指定 URL 通配符并返回自定义 Mock JSON / 状态码（可列表/清除） |
| **模拟与知识（3）** | `lucent_emulate_device` | **NEW** 一键切换移动端/平板设备视口、DPR 与 UA（`iphone15` / `pixel8` / `ipad` / `custom` / `reset`） |
| | `lucent_search_memory` | **NEW** 调用 Lucent 本地离线语义记忆检索用户历史浏览过的网页知识 |
| | `lucent_bookmarks` | **NEW** 搜索、列出或新增用户的 Lucent 浏览器书签 |
| **人机协同（1）** | `lucent_request_human_attention` | 遇到登录、2FA、支付、人机校验时平滑交权给用户（解锁防误触层、底部切换「你正在控制 / 交还给 Agent」），支持 `waitForReturn: true` |

---

## 5. 实时 Agent 控制态 HUD、防误触锁与接管机制（`v1.0.4+`）

当 MCP Agent 或内置 Autopilot 操作任务空间时，页面自动挂载隔离在 Closed Shadow DOM（`#__lucent_agent_hud__`，完全不污染 `@N` 快照）中的协作层：

- **Agent 正在控制（`agent-controlling`）**：
  - 视口边缘亮起钴蓝呼吸流光边框，覆盖全屏透明防误触锁层；用户此时点击页面会给出柔光提示并高亮下方 **`接管`** 按钮；
  - 页面内实时渲染**平滑移动的 AI 虚拟光标 + 动作胶囊**（`正在浏览网页`、`正在点击「...」`、`正在填写「...」`、`正在拖拽`）及目标涟漪动效；CDP 原生指针事件执行毫秒级 Shield 穿透，不阻塞 AI 自身操作；
  - 底部暗色毛玻璃悬浮条（支持拖拽移动）展示任务名与 **`接管`** / **`终止任务`** 按钮。
- **用户接管（`user-controlling`）**：
  - 用户点 **`接管`** 或 Agent 调用 `lucent_request_human_attention` 后，防误触锁瞬间解除、虚拟光标隐藏、底部平滑切换为 **`你正在控制`** + **`交还给 Agent`** + **`终止任务`**；
  - 接管期间 MCP 写操作返回结构化暂停提示，直至用户点击 **`交还给 Agent`** 后无缝继续。

---

## 6. AI 自动化最佳实践

1. **先建后台空间，用完即清理**：始终用 `lucent_use_or_create_task_space` 开场，结束调用 `lucent_complete_task_space`。
2. **多步表单走 `lucent_batch_actions`，连续交互开 `diff: true`**：填写多个输入框 + 提交合为一次批量调用；操作后的二次观察用 `lucent_snapshot({ tabId, diff: true })` 可节约 70%+ Token。
3. **视觉定位用 Set-of-Mark**：遇到图标无文字、Canvas 或复杂可视化界面，调用 `lucent_screenshot({ tabId, annotateRefs: true })` 直接看图按 `@N` 精准点击。
4. **数据接口优先 `lucent_page_fetch` / `lucent_extract_table`**：已登录后台页面批量拉取列表数据时，用带登录态 `page_fetch` 或结构化表格提取远快于反复翻页抓 DOM。
5. **涉及登录/支付/人机校验绝不硬闯**：立即调用 `lucent_request_human_attention` 请用户在可见窗口亲自操作。
