---
name: lucent-browser
description: Drive Lucent Browser in isolated background AI Task Spaces (inheriting real logged-in sessions without stealing user focus) via standard MCP or Ego-Lite style code-driven JS scripts, with incremental @N semantic snapshots, Set-of-Mark visual screenshots, batch actions, file upload/download, structured table extraction, authenticated pageFetch, CDP JSON mocks, device emulation, PDF/offline archiving, and local semantic memory/bookmarks integration.
---

# Lucent Browser Automation Skill (`lucent-browser`) · v1.10.0

Use this skill whenever the user wants you to inspect, test, debug, extract from, or automate live web pages inside their **Lucent Browser** — especially sites that already use their real login session, internal dashboards, or frontend apps needing Console/Network X-Ray debugging & API mocking.

## Core Principles (High-Speed, Low-Token, Safe Automation)

1. **Never steal the user's focus**: Always run automated tasks inside a background **AI Task Space** via `lucent_use_or_create_task_space` (MCP) or `lucent.useOrCreateTaskSpace(...)` (CLI). Background Task Spaces inherit real logged-in cookies (`persist:lucent`) while leaving the user's active Space untouched, and automatically run in fast background mode.
2. **Use incremental diff & viewport-only `@N` snapshots**:
   - Call `lucent_snapshot` with `viewportOnly: true` on huge pages so above-the-fold buttons aren't pushed out by header nav links.
   - After an action on the same URL, pass `diff: true` (or `diffSnapshot: true` on `click`/`fill`/`batch_actions`) to get ONLY added/changed/removed elements — saving **80%+ tokens**.
   - When dealing with icon-only buttons or canvas UIs, call `lucent_screenshot` with `annotateRefs: true` (Set-of-Mark `@1/@2/@3` visual boxes).
3. **Collapse multi-step forms into 1 round-trip**:
   - Prefer `lucent_batch_actions` (fill + click + hover + wait + snapshot in a single MCP call) or `lucent_run_script` / CLI `run`.
   - For reading paginated API JSON on logged-in sites, prefer `lucent_page_fetch` (20× faster than clicking "Next Page") or `lucent_extract_table` for HTML tables & repeating cards.
4. **Handle rich editors, dialogs, uploads & network waits cleanly**:
   - Use `useNativeType: true` on `lucent_fill` for Notion/Feishu/Monaco/Slate editors (CDP `Input.insertText`).
   - Configure `lucent_handle_dialog` (`accept` / `dismiss`) before clicking actions that trigger `alert()`/`confirm()`.
   - Use `lucent_upload_file` to inject local files directly into `<input type="file">` without blocking OS dialogs, and `lucent_downloads({ waitForComplete: true })` to retrieve exported CSV/Excel/PDF paths.
   - Pass save=true to deliver a screenshot. Use the returned path and operationId. Do not write to excluded drives or use a local fallback. Request software installation only on explicit user instruction. Leave the task open for pending human decisions.
   - Use `lucent_wait_for` with `networkIdleMs` or `responseUrlContains` instead of guessing fixed delays.
5. **Respect Sensitive Action Guard & Human-in-the-loop handoff**:
   - Never bypass CAPTCHAs, QR logins, 2FA, or payment confirmations.
   - Lucent's built-in Sensitive Action Guard automatically pauses risky clicks (pay/delete/transfer/checkout) and notifies the user; if blocked, inform the user and wait for explicit approval.
6. **Clean up when done**: Call `lucent_complete_task_space` / `lucent.completeTaskSpace(spaceId)` to release RAM.

---

## Mode 1: Code-Driven CLI Workflow (Fastest & Lowest Token Usage)

Run a complete multi-step workflow in **one command** via stdin:

```bash
node "{{LUCENT_CLI_PATH}}" run <<'JS'
const { spaceId, tabId } = await lucent.useOrCreateTaskSpace('AI · 巡检任务', {
  url: 'https://example.com'
});

// 1. Compact viewport-prioritized @N snapshot
const snap = await lucent.snapshot(tabId, { viewportOnly: true });

// 2. Execute multi-step form/clicks in one batch with trailing diff snapshot
// await lucent.batchActions(tabId, [
//   { action: 'fill', target: '@1', value: 'Lucent' },
//   { action: 'click', target: '@2' },
//   { action: 'wait_for', networkIdleMs: 400 }
// ], { diffSnapshot: true });

// 3. Extract structured table or run authenticated same-origin fetch
// const table = await lucent.extractTable(tabId, { saveCsvPath: 'C:/tmp/out.csv' });
// const api = await lucent.pageFetch(tabId, '/api/status');

await lucent.completeTaskSpace(spaceId);
return { snapPreview: snap.slice(0, 300) };
JS
```

---

## Mode 2: Standard MCP Tools (35 Tools via `stdio` or Streamable HTTP)

- **Spaces & Tabs**: `lucent_list_spaces`, `lucent_use_or_create_task_space`, `lucent_complete_task_space`, `lucent_list_tabs`, `lucent_open_tab`, `lucent_close_tab`
- **Perception & Extraction**: `lucent_snapshot` (`diff`, `viewportOnly`), `lucent_read_page`, `lucent_screenshot` (`annotateRefs`, `fullPage`), `lucent_extract_table`
- **Interaction & Batching**: `lucent_navigate`, `lucent_click` (`button`, `clickCount`, `diffSnapshot`), `lucent_fill` (`useNativeType`), `lucent_hover`, `lucent_drag_and_drop`, `lucent_press_key`, `lucent_scroll`, `lucent_wait_for` (`networkIdleMs`, `responseUrlContains`), `lucent_batch_actions`, `lucent_run_script`, `lucent_handle_dialog`
- **Files & Exports**: `lucent_upload_file`, `lucent_storage_plan`, `lucent_download`, `lucent_downloads`, `lucent_software`, `lucent_save_page` (`pdf` / `archive`)
- **DevTools, API & QA**: `lucent_console_logs`, `lucent_network_logs`, `lucent_page_fetch`, `lucent_mock_route`, `lucent_emulate_device`
- **Local Brain & Human Handoff**: `lucent_search_memory`, `lucent_bookmarks`, `lucent_request_human_attention`

> Auto-discovery connection metadata is maintained automatically by Lucent at `{{LUCENT_CONN_PATH}}` while `Lucent.exe` is running.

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
