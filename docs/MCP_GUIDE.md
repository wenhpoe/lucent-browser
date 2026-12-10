# Lucent Browser · MCP 服务与 Ego-Lite AI 接管指南（v1.0.0）

> Lucent 内置原生 **Model Context Protocol（MCP）服务器**与 **Ego-Lite 风格代码驱动 CLI**，让 Antigravity、Claude Code、Cursor、Codex 等外部 AI 助手可以在**后台独立 AI 任务空间**中操作真实浏览器——共享你的登录态、支持 `@N` 语义快照与 X-Ray 接口透视、**绝不抢占你当前正在浏览的标签页和焦点**。

---

## 1. 架构与传输协议

核心组件由主进程服务端与零依赖外部入口组成：

| 组件 | 路径 | 职责 |
| :--- | :--- | :--- |
| 本地 MCP 服务器 | [`src/main/mcp/mcp-server.ts`](../src/main/mcp/mcp-server.ts) | 仅绑定 `127.0.0.1`（默认端口 `19388`），支持标准 MCP Streamable HTTP（`/mcp`，兼容协议 `2025-03-26` / `2024-11-05`）及高速 REST 入口（`/api/call`、`/health`） |
| AI 工具运行时 | [`src/main/mcp/agent-runtime.ts`](../src/main/mcp/agent-runtime.ts) | 实现全部 19 个浏览器操控、后台空间隔离、静默截屏、Console/X-Ray 抓包与人工介入提示工具 |
| `@N` 语义快照引擎 | [`src/main/mcp/snapshot-engine.ts`](../src/main/mcp/snapshot-engine.ts) | 生成极省 Token 的 `@1 / @2 / @3` 交互索引树，穿透 Shadow DOM 与同源 iframe，**自动遮蔽密码框明文**，支持 React/Vue 受控组件安全填值 |
| 零依赖 stdio 桥接器 | [`mcp/lucent-mcp.mjs`](../mcp/lucent-mcp.mjs) | 供各类支持 stdio MCP 的客户端直接拉起；自动读取本机 `mcp-connection.json` 获取端口与密钥，**密钥轮换后无需手改配置** |
| Ego-Lite 代码驱动 CLI | [`mcp/lucent-cli.mjs`](../mcp/lucent-cli.mjs) | 支持 `status` / `tools` / `call` / `run`，可在一次调用中连续执行多步异步 JS 流程，大幅减少模型来回轮次 |
| Agent Skill 模板 | [`mcp/skill/SKILL.md`](../mcp/skill/SKILL.md) | 可在「设置 → MCP 与 AI 接管」一键安装至 `~/.agents/skills/lucent-browser/SKILL.md` |

---

## 2. 安全边界（默认零暴露）

1. **严格仅限本机回环**：HTTP 服务强制绑定 `127.0.0.1`，不对外网或局域网暴露。
2. **恒定时间 Bearer Token 鉴权**：首次启动自动生成高熵随机 Token，经系统 `safeStorage` 加密保存在设置中，并同步写入用户数据目录的 `mcp-connection.json`：
   - Windows：`%APPDATA%\lucent-browser\mcp-connection.json`
   - macOS：`~/Library/Application Support/lucent-browser/mcp-connection.json`
   - 可在「设置 → MCP 与 AI 接管」随时一键**重置密钥**或直接关闭总开关。
3. **Origin DNS-Rebinding 防护**：若请求携带 `Origin` 头，仅放行 `127.0.0.1`、`localhost`、`[::1]`。
4. **隐私与权限细粒度开关**：
   - `allowPersonalTabs`：控制是否允许 AI 按需读取/操作你的个人空间标签（关闭后强制仅能操作 AI 自己创建的任务空间）；
   - X-Ray 抓包与 Console 权限可单独开关；
   - 快照引擎自动对 `type="password"` 输入框做脱敏掩码处理，绝不回传明文密码。

---

## 3. 客户端接入方式

### 方式 A：标准 stdio MCP（推荐 · Antigravity / Claude Code / Cursor / Codex 通用）

在客户端的 MCP 配置文件（如 Antigravity 的 `C:\Users\<你>\.gemini\config\mcp_config.json`）中添加：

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

> 优点：无需手动粘贴 Token 或端口，桥接器会自动发现正在运行的 Lucent 实例。

### 方式 B：Streamable HTTP 直连

```json
{
  "mcpServers": {
    "lucent-browser": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:19388/mcp",
      "headers": {
        "Authorization": "Bearer <在设置页复制你的 Bearer 密钥>"
      }
    }
  }
}
```

> 在 Lucent 内打开 `lucent://settings` → **MCP 与 AI 接管**，可直接一键复制带真实绝对路径与密钥的完整 JSON 配置。

### 方式 C：Ego-Lite 风格代码驱动 CLI（单轮多步执行）

```bash
# 查看运行状态
node mcp/lucent-cli.mjs status

# 在后台 AI 空间连贯执行多步操作并自动清理
node mcp/lucent-cli.mjs run <<'JS'
const { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 巡检任务', {
  url: 'https://github.com'
});
const snap = await lucent.snapshot(tabId);
console.log(snap.slice(0, 1200));
const errors = await lucent.consoleLogs(tabId, { level: 'error' });
await lucent.completeTaskSpace(spaceId);
return { ok: true, consoleErrors: errors.length };
JS
```

---

## 4. 全部 19 个 MCP 工具参考清单

| 分类 | 工具名称 | 核心作用 |
| :--- | :--- | :--- |
| **任务空间** | `lucent_list_spaces` | 列出全部工作空间、活跃状态、AI 空间标记、待人工介入标记与标签数 |
| | `lucent_use_or_create_task_space` | 复用或创建后台 AI 任务空间（默认继承登录态且不抢用户焦点；`isolatedSession: true` 可开纯净隔离 Cookie 分区） |
| | `lucent_complete_task_space` | 任务结束后关闭并释放 AI 空间内存（传 `keepHibernated: true` 可休眠保留） |
| **标签与导航** | `lucent_list_tabs` | 列出标签页 ID、所属空间、标题、URL、加载与休眠状态 |
| | `lucent_open_tab` | 在后台空间打开 URL 并等待加载（可选 `enableObservability: true` 提前挂载抓包） |
| | `lucent_close_tab` | 关闭指定标签页 |
| | `lucent_navigate` | 跳转 URL，或执行 `back` / `forward` / `reload` |
| **感知与视觉** | `lucent_snapshot` | 获取 `@1 / @2` 交互语义快照（优先使用，速度最快、Token 最省） |
| | `lucent_read_page` | 通过 Readability + DOM 兜底提取干净 Markdown 正文 |
| | `lucent_screenshot` | 静默截取视口或全页 JPEG（后台空间同样有效、不抢焦点） |
| **交互操控** | `lucent_click` | 按 `@N`、`text=...`、`css=...` 或坐标 `(x, y)` 点击（支持 `nativeMouse: true` CDP 真实鼠标事件） |
| | `lucent_fill` | 向 `input` / `textarea` / `contenteditable` / `select` 安全填值（兼容 React/Vue）并支持 `submit: true` |
| | `lucent_press_key` | 发送真实键盘按键或组合键（如 `Enter`、`Escape`、`Control+K`） |
| | `lucent_scroll` | 向上/向下/置顶/置底滚动页面或指定容器 |
| | `lucent_wait_for` | 等待元素出现、文本可见、URL 匹配（主进程轮询，跨文档跳转不丢失）或固定延时 |
| | `lucent_run_script` | 在页面内直接执行异步 JS（内置 `lucent.snapshot/click/fill/waitFor/text/sleep` 助手） |
| **调试与透视** | `lucent_console_logs` | 抓取页面 Console 日志与未捕获 JS 异常（按 `all/error/warn` 过滤） |
| | `lucent_network_logs` | 抓取 HTTP/HTTPS 网络请求与 X-Ray JSON 预览；传 `requestId` 读取完整响应体 |
| **人机协同** | `lucent_request_human_attention` | 遇到扫码登录、2FA、验证码或最终人工确认时，点亮空间「需要你处理」呼吸信标并弹 Toast 通知用户 |

---

## 5. AI 自动化最佳实践

1. **先建后台空间，用完即清理**：始终以 `lucent_use_or_create_task_space` 开场，任务结束调用 `lucent_complete_task_space` 释放内存。
2. **快照优先于截图**：先用 `lucent_snapshot` 拿 `@N` 索引快速定位交互元素，仅在排查视觉排版、图表或 Canvas 时再调 `lucent_screenshot`。
3. **跨页跳转用 `urlContains`**：点击提交导致整页跳转后，调用 `lucent_wait_for({ tabId, urlContains: '...' })`（主进程直接安全轮询 `webContents.getURL()`），再重新执行 `lucent_snapshot` 获取新页面索引。
4. **需要人工操作绝不硬闯**：遇到二维码登录、支付确认、二次验证或人机校验时，调用 `lucent_request_human_attention` 交由用户在可见窗口亲自完成。
