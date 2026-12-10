---
name: lucent-browser
description: Drive Lucent Browser in isolated background AI Task Spaces (inheriting real logged-in sessions without stealing user focus) via standard MCP or Ego-Lite style code-driven JS scripts, with @N semantic snapshots, X-Ray network/JSON inspection, and Console error capture.
---

# Lucent Browser Automation Skill (`lucent-browser`)

Use this skill whenever the user wants you to inspect, test, debug, or automate live web pages inside their **Lucent Browser** — especially sites that already require their real login session, internal dashboards, or frontend apps needing Console/Network X-Ray debugging.

## Core Principles (Ego-Lite Parallel Collaboration Model)

1. **Never steal the user's focus**: Always run automated tasks inside a background **AI Task Space** via `lucent_use_or_create_task_space` (MCP) or `lucent.useOrCreateTaskSpace(...)` (CLI). Background Task Spaces inherit the user's real logged-in cookies (`persist:lucent`) while leaving the user's active Space and tabs completely untouched.
2. **Prefer `@N` semantic snapshots over screenshots**: Call `lucent_snapshot` / `lucent.snapshot(tabId)` first. It pierces Shadow DOM & same-origin iframes, masks password values, and emits ultra-compact `[@1]`, `[@2]` refs that use a fraction of the tokens of screenshots or raw HTML.
3. **Batch multi-step workflows to save tokens & latency**:
   - When using **CLI**, execute multi-step async JavaScript in a single `node "{{LUCENT_CLI_PATH}}" run` invocation!
   - When using **MCP**, use `lucent_run_script` to chain fill/click/wait/extract operations inside the page in one round-trip.
4. **Use X-Ray & Console tools for web debugging**: Enable observability (`enableObservability: true` on `openTab` or call `networkLogs` / `consoleLogs`) to capture live frontend errors and full Fetch/XHR JSON payloads.
5. **Human-in-the-loop handoff**: Never attempt to bypass CAPTCHAs, QR logins, 2FA, or payment confirmations. Call `lucent_request_human_attention` (or `lucent.requestAttention(spaceId, "需要你处理", "...")`) so Lucent lights up the Space's icy-blue attention beacon and notifies the user to step in.
6. **Clean up when done**: Call `lucent_complete_task_space` / `lucent.completeTaskSpace(spaceId)` to close temporary AI Task Spaces and release RAM.

---

## Mode 1: Code-Driven CLI Workflow (Fastest & Lowest Token Usage)

Run a complete multi-step workflow in **one command** via stdin:

```bash
node "{{LUCENT_CLI_PATH}}" run <<'JS'
const { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 巡检任务', {
  url: 'https://example.com'
});

// 1. Inspect interactive elements via compact @N snapshot
const snap = await lucent.snapshot(tabId);
console.log(snap);

// 2. Interact using @N refs or CSS/text locators
// await lucent.fill(tabId, '@1', 'query', { submit: true });
// await lucent.waitFor(tabId, { text: 'Results', timeoutMs: 8000 });

// 3. Inspect frontend errors & API JSON payloads (Lucent X-Ray)
const errors = await lucent.consoleLogs(tabId, { level: 'error' });
const net = await lucent.networkLogs(tabId, { onlyApi: true });

// 4. Clean up background AI Task Space
await lucent.completeTaskSpace(spaceId);
return { errors, apiCount: net.networkCount };
JS
```

### Quick One-Line CLI Subcommands
- `node "{{LUCENT_CLI_PATH}}" status` — Check if Lucent MCP server is running
- `node "{{LUCENT_CLI_PATH}}" spaces` — List all Spaces and AI Task Spaces
- `node "{{LUCENT_CLI_PATH}}" tabs [spaceId]` — List tabs
- `node "{{LUCENT_CLI_PATH}}" snapshot [tabId]` — Print compact `@1/@2` snapshot
- `node "{{LUCENT_CLI_PATH}}" read [tabId]` — Extract clean Readability Markdown
- `node "{{LUCENT_CLI_PATH}}" console [tabId]` — Print Console errors & logs
- `node "{{LUCENT_CLI_PATH}}" network [tabId]` — Print Network & X-Ray JSON captures

---

## Mode 2: Standard MCP Tools (`stdio` Bridge or Streamable HTTP)

If the Lucent MCP server is connected in your client (`node "{{LUCENT_MCP_PATH}}"`), call tools directly:
- **Spaces & Tabs**: `lucent_list_spaces`, `lucent_use_or_create_task_space`, `lucent_complete_task_space`, `lucent_list_tabs`, `lucent_open_tab`, `lucent_close_tab`
- **Page Perception**: `lucent_snapshot`, `lucent_read_page`, `lucent_screenshot`
- **Interaction & Batch JS**: `lucent_navigate`, `lucent_click`, `lucent_fill`, `lucent_press_key`, `lucent_scroll`, `lucent_wait_for`, `lucent_run_script`
- **DevTools & X-Ray**: `lucent_console_logs`, `lucent_network_logs`
- **Human Handoff**: `lucent_request_human_attention`

> Auto-discovery connection metadata is maintained automatically by Lucent at `{{LUCENT_CONN_PATH}}` while `Lucent.exe` is running.
