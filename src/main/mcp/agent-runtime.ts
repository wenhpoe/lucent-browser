import { extractPageContent } from '@main/ai/page-extractor'
import type { BrowserManager } from '@main/window/browser-manager'
import type { WindowRegistry } from '@main/window/window-registry'
import {
  buildClickExecScript,
  buildFillExecScript,
  buildResolveRectExecScript,
  buildRunScriptExecScript,
  buildScrollExecScript,
  buildSnapshotExecScript,
  buildWaitForExecScript,
  type SnapshotResult
} from './snapshot-engine'

export interface McpToolDefinition {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}

export type McpContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }

export interface McpToolExecutionResult {
  content: McpContentBlock[]
  isError?: boolean
  summary: string
  status?: 'ok' | 'error' | 'attention'
  spaceId?: string
  tabId?: string
  data?: unknown
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: 'lucent_list_spaces',
    description:
      'List all browser Spaces (workspaces), including active state, AI Task Space markers, human-attention flags, and tab counts.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'lucent_use_or_create_task_space',
    description:
      'Ego-Lite style background Task Space: reuse an existing AI Task Space by name or create a new isolated background Space that inherits real logged-in cookies without stealing the user’s focus.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Task Space name (e.g. "AI · GitHub PR Check"). Reused if already open.'
        },
        url: {
          type: 'string',
          description: 'Optional initial http(s) URL to load in the Task Space.'
        },
        isolatedSession: {
          type: 'boolean',
          description:
            'If false (default), inherits the user’s real logged-in cookies & sessions. Set true for a clean isolated cookie partition.'
        }
      }
    }
  },
  {
    name: 'lucent_complete_task_space',
    description:
      'Clean up an AI Task Space when a task finishes (closes its tabs and frees memory, or hibernates it if keepHibernated=true).',
    inputSchema: {
      type: 'object',
      properties: {
        spaceId: { type: 'string', description: 'Target AI Task Space ID.' },
        keepHibernated: {
          type: 'boolean',
          description: 'If true, hibernate tabs instead of closing the Space.'
        }
      },
      required: ['spaceId']
    }
  },
  {
    name: 'lucent_list_tabs',
    description:
      'List browser tabs with id, spaceId, title, url, loading & hibernated status. Pass spaceId to filter to a specific Space.',
    inputSchema: {
      type: 'object',
      properties: {
        spaceId: { type: 'string', description: 'Optional Space ID filter.' }
      }
    }
  },
  {
    name: 'lucent_open_tab',
    description:
      'Open an http(s) URL in a background tab (defaults to an AI Task Space so it never interrupts the user) and wait for initial load.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target http(s) URL.' },
        spaceId: {
          type: 'string',
          description: 'Target Space ID. If omitted, uses/creates the default AI Task Space.'
        },
        waitUntilLoaded: {
          type: 'boolean',
          description: 'Wait for page load completion before returning (default true).'
        },
        enableObservability: {
          type: 'boolean',
          description: 'Attach lightweight Console & Network capture early before navigation (default false).'
        }
      },
      required: ['url']
    }
  },
  {
    name: 'lucent_close_tab',
    description: 'Close a browser tab by tabId.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Tab ID to close.' }
      },
      required: ['tabId']
    }
  },
  {
    name: 'lucent_navigate',
    description:
      'Navigate a tab to a URL, or perform back / forward / reload, and wait until loaded.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId (optional if an AI Task Space is active).' },
        url: { type: 'string', description: 'Destination http(s) URL.' },
        action: {
          type: 'string',
          enum: ['goto', 'back', 'forward', 'reload'],
          description: 'Navigation action (default "goto").'
        },
        waitUntilLoaded: { type: 'boolean', description: 'Wait for load completion (default true).' }
      }
    }
  },
  {
    name: 'lucent_snapshot',
    description:
      'Capture a compact Ego-Lite style interactive semantic snapshot with @1, @2, @3 element refs (pierces Shadow DOM & same-origin iframes, masks password inputs). Always prefer this over screenshots for fast, low-token page understanding.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        selector: {
          type: 'string',
          description: 'Optional root CSS selector or @ref to scope the snapshot.'
        },
        maxElements: {
          type: 'number',
          description: 'Max interactive refs to emit (20-400, default 180).'
        },
        includeText: {
          type: 'boolean',
          description: 'Include headings and alert/status text lines (default true).'
        }
      }
    }
  },
  {
    name: 'lucent_read_page',
    description:
      'Extract clean, reader-grade Markdown article/body text from a tab using Readability + DOM fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' }
      }
    }
  },
  {
    name: 'lucent_screenshot',
    description:
      'Capture a visual JPEG screenshot of the tab (works silently even on background AI Task Space tabs without stealing focus).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        fullPage: {
          type: 'boolean',
          description: 'Attempt full-page capture via CDP when true (default false, viewport only).'
        }
      }
    }
  },
  {
    name: 'lucent_click',
    description:
      'Click an interactive element using an @N ref from lucent_snapshot, text=..., css=..., or explicit viewport coordinates (x, y).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        target: {
          type: 'string',
          description: 'Element locator: "@5", "text=提交", "css=button.primary", or CSS selector.'
        },
        x: { type: 'number', description: 'Optional viewport X coordinate click.' },
        y: { type: 'number', description: 'Optional viewport Y coordinate click.' },
        nativeMouse: {
          type: 'boolean',
          description: 'Also dispatch native Chromium mouse event via CDP (useful for canvas/complex menus).'
        }
      }
    }
  },
  {
    name: 'lucent_fill',
    description:
      'Fill an input, textarea, contenteditable, or <select> element by @N ref or selector (React/Vue controlled-input safe).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        target: { type: 'string', description: 'Element locator: "@2", "css=input[name=q]", etc.' },
        value: { type: 'string', description: 'Value or select option label to enter.' },
        submit: { type: 'boolean', description: 'Press Enter / submit form after filling (default false).' }
      },
      required: ['target', 'value']
    }
  },
  {
    name: 'lucent_press_key',
    description:
      'Dispatch a real keyboard key or shortcut (e.g. "Enter", "Escape", "Tab", "ArrowDown", "Control+A") to the tab.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        key: { type: 'string', description: 'Key name or combo like "Enter", "Escape", "Control+K".' }
      },
      required: ['key']
    }
  },
  {
    name: 'lucent_scroll',
    description: 'Scroll the page or a specific scrollable container.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        direction: {
          type: 'string',
          enum: ['down', 'up', 'top', 'bottom'],
          description: 'Scroll direction (default "down").'
        },
        amount: { type: 'number', description: 'Pixels to scroll (defaults to 75% of viewport height).' },
        target: { type: 'string', description: 'Optional container selector or @ref.' }
      }
    }
  },
  {
    name: 'lucent_wait_for',
    description: 'Wait until a selector appears, text becomes visible, URL matches a substring, or a delay elapses.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        selector: { type: 'string', description: 'CSS selector or @ref to wait for.' },
        text: { type: 'string', description: 'Visible text substring to wait for.' },
        urlContains: { type: 'string', description: 'URL substring to wait for.' },
        delayMs: { type: 'number', description: 'Fixed delay in milliseconds (max 15000).' },
        timeoutMs: { type: 'number', description: 'Wait timeout in ms (default 8000, max 30000).' }
      }
    }
  },
  {
    name: 'lucent_run_script',
    description:
      'Ego-Lite code-driven execution: run an async JavaScript body directly inside the page with injected `lucent` helpers (`lucent.snapshot()`, `lucent.click("@3")`, `lucent.fill("@2", "x")`, `lucent.waitFor({text})`, `lucent.text(sel)`, `lucent.sleep(ms)`). Use `return ...` to return JSON data in one round-trip.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        code: {
          type: 'string',
          description: 'Async JavaScript function body. Example: `lucent.fill("@1", "lucent", {submit:true}); await lucent.sleep(500); return lucent.snapshot();`'
        }
      },
      required: ['code']
    }
  },
  {
    name: 'lucent_console_logs',
    description:
      'Lucent DevTools hook: read console logs and uncaught JS exceptions from a tab (auto-attaches lightweight CDP logging).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        level: {
          type: 'string',
          enum: ['all', 'error', 'warn'],
          description: 'Filter console entries (default "all").'
        },
        limit: { type: 'number', description: 'Maximum entries to return (default 50).' },
        clear: { type: 'boolean', description: 'Clear console buffer before/after reading.' }
      }
    }
  },
  {
    name: 'lucent_network_logs',
    description:
      'Lucent X-Ray & Network inspector: list recent HTTP/HTTPS requests with status, duration, and X-Ray JSON previews; pass requestId to fetch the full response body.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        requestId: {
          type: 'string',
          description: 'If provided, returns the full formatted response body for this specific requestId.'
        },
        urlPattern: { type: 'string', description: 'Case-insensitive URL substring filter.' },
        onlyApi: {
          type: 'boolean',
          description: 'Only include Fetch/XHR/API requests (default false).'
        },
        statusMin: { type: 'number', description: 'Filter by minimum HTTP status code (e.g. 400 for errors).' },
        limit: { type: 'number', description: 'Maximum requests to return (default 40).' },
        enableXRay: {
          type: 'boolean',
          description: 'Enable X-Ray JSON capture on this tab for subsequent requests (default true).'
        }
      }
    }
  },
  {
    name: 'lucent_request_human_attention',
    description:
      'Human-in-the-loop handoff: illuminate the Space with Lucent’s luminous "需要你处理" beacon and toast notification when human intervention (QR login, CAPTCHA, 2FA, payment, final approval) is required.',
    inputSchema: {
      type: 'object',
      properties: {
        spaceId: { type: 'string', description: 'Space ID requiring user attention.' },
        tabId: { type: 'string', description: 'Alternative: tabId whose Space requires attention.' },
        label: {
          type: 'string',
          description: 'Short badge label shown on the Space card (default "需要你处理").'
        },
        message: {
          type: 'string',
          description: 'Detailed instruction shown in the toast notification for the user.'
        },
        clear: {
          type: 'boolean',
          description: 'Set true to clear the attention flag and hand control back to Agent.'
        },
        waitForReturn: {
          type: 'boolean',
          description:
            'If true, pauses until the user completes manual interaction and clicks "交还给 Agent" (or stops the task).'
        },
        timeoutMs: {
          type: 'number',
          description: 'Optional wait timeout in ms when waitForReturn=true (default 180000, max 300000).'
        }
      }
    }
  }
]

function isAllowedNavUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (s === 'about:blank') return s
  try {
    const u = new URL(s)
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString()
    }
    return null
  } catch {
    if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(s)) {
      return `http://${s}`
    }
    if (!/\s/.test(s) && /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(s)) {
      return `https://${s}`
    }
    return null
  }
}

function parseKeyCombo(rawKey: string): {
  keyCode: string
  modifiers: Array<'control' | 'shift' | 'alt' | 'meta'>
  char?: string
} {
  const parts = rawKey
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
  const modifiers: Array<'control' | 'shift' | 'alt' | 'meta'> = []
  let keyCode = parts[parts.length - 1] || 'Enter'
  for (const p of parts.slice(0, -1)) {
    const low = p.toLowerCase()
    if (low === 'ctrl' || low === 'control') modifiers.push('control')
    else if (low === 'shift') modifiers.push('shift')
    else if (low === 'alt' || low === 'option') modifiers.push('alt')
    else if (low === 'meta' || low === 'cmd' || low === 'command') modifiers.push('meta')
  }
  const alias: Record<string, string> = {
    enter: 'Return',
    return: 'Return',
    esc: 'Escape',
    escape: 'Escape',
    tab: 'Tab',
    space: 'Space',
    backspace: 'Backspace',
    delete: 'Delete',
    del: 'Delete',
    arrowup: 'Up',
    up: 'Up',
    arrowdown: 'Down',
    down: 'Down',
    arrowleft: 'Left',
    left: 'Left',
    arrowright: 'Right',
    right: 'Right',
    home: 'Home',
    end: 'End',
    pageup: 'PageUp',
    pagedown: 'PageDown'
  }
  const mapped = alias[keyCode.toLowerCase()]
  if (mapped) {
    keyCode = mapped
  }
  const char =
    modifiers.length === 0 && keyCode.length === 1
      ? keyCode
      : keyCode === 'Space' && modifiers.length === 0
        ? ' '
        : undefined
  return { keyCode, modifiers, char }
}

function textResult(
  text: string,
  summary: string,
  extra?: Partial<McpToolExecutionResult>
): McpToolExecutionResult {
  return {
    content: [{ type: 'text', text }],
    summary,
    status: extra?.isError ? 'error' : extra?.status ?? 'ok',
    ...extra
  }
}

export class LucentAgentRuntime {
  private lastAiSpaceId: string | null = null
  private lastAiTabId: string | null = null

  constructor(private registry: WindowRegistry) {}

  private getPrimaryBrowser(): BrowserManager {
    const nonIncognito = this.registry.getAll().find((m) => !m.isIncognito)
    const target = nonIncognito ?? this.registry.getFocusedOrPrimary()
    if (!target) {
      throw new Error('Lucent 浏览器当前没有打开的窗口，请先启动或显示 Lucent 窗口。')
    }
    return target
  }

  private getMcpSettings() {
    return this.registry.services.settings.get().mcp
  }

  private ensureDefaultTaskSpace(browser: BrowserManager, preferredName?: string): string {
    const snap = browser.getStateSnapshot()
    if (preferredName) {
      const existingByName = snap.spaces.find(
        (s) => s.isAiTask && s.name.toLowerCase() === preferredName.trim().toLowerCase()
      )
      if (existingByName) {
        this.lastAiSpaceId = existingByName.id
        return existingByName.id
      }
    }
    if (!preferredName && this.lastAiSpaceId && snap.spaces.some((s) => s.id === this.lastAiSpaceId)) {
      return this.lastAiSpaceId
    }
    if (!preferredName) {
      const anyAi = snap.spaces.find((s) => s.isAiTask)
      if (anyAi) {
        this.lastAiSpaceId = anyAi.id
        return anyAi.id
      }
    }
    const sid = browser.createSpace({
      name: preferredName?.trim() || 'AI 任务空间',
      url: 'about:blank',
      activate: false,
      isolated: false,
      isAiTask: true
    })
    this.lastAiSpaceId = sid
    return sid
  }

  private resolveTargetTab(
    browser: BrowserManager,
    explicitTabId?: string,
    explicitSpaceId?: string
  ): { tabId: string; spaceId: string } {
    const mcpCfg = this.getMcpSettings()
    const snap = browser.getStateSnapshot()

    if (explicitTabId) {
      const found = snap.allTabs.find((t) => t.id === explicitTabId)
      if (!found) {
        throw new Error(`未找到标签页 ${explicitTabId}（可能已关闭，请调用 lucent_list_tabs 刷新）`)
      }
      if (!mcpCfg.allowPersonalTabs && !browser.isAiTaskSpace(found.spaceId)) {
        throw new Error(
          '当前已启用「严格空间隔离」，仅允许 AI 操作 AI 任务空间内的标签页。可在 Lucent 设置 → MCP 控制中心开启允许访问个人标签页，或改用 lucent_use_or_create_task_space。'
        )
      }
      return { tabId: found.id, spaceId: found.spaceId }
    }

    if (explicitSpaceId) {
      const sp = snap.spaces.find((s) => s.id === explicitSpaceId)
      if (!sp) throw new Error(`未找到空间 ${explicitSpaceId}`)
      if (!mcpCfg.allowPersonalTabs && !sp.isAiTask) {
        throw new Error('当前已启用严格隔离模式，仅允许操作 AI 任务空间。')
      }
      const tab =
        (sp.activeTabId ? snap.allTabs.find((t) => t.id === sp.activeTabId) : null) ??
        snap.allTabs.find((t) => t.spaceId === sp.id)
      if (!tab) throw new Error(`空间 ${explicitSpaceId} 内没有可用标签页`)
      return { tabId: tab.id, spaceId: sp.id }
    }

    // Prefer last used AI tab or AI Task Space tab so we never touch user's personal tab by accident
    if (this.lastAiTabId) {
      const last = snap.allTabs.find((t) => t.id === this.lastAiTabId && !t.isInternal)
      if (last && (mcpCfg.allowPersonalTabs || browser.isAiTaskSpace(last.spaceId))) {
        return { tabId: last.id, spaceId: last.spaceId }
      }
    }

    const aiSpace = snap.spaces.find((s) => s.isAiTask)
    if (aiSpace) {
      const aiTab =
        (aiSpace.activeTabId ? snap.allTabs.find((t) => t.id === aiSpace.activeTabId) : null) ??
        snap.allTabs.find((t) => t.spaceId === aiSpace.id)
      if (aiTab) return { tabId: aiTab.id, spaceId: aiSpace.id }
    }

    if (mcpCfg.allowPersonalTabs && snap.activeTabId) {
      const active = snap.allTabs.find((t) => t.id === snap.activeTabId)
      if (active) return { tabId: active.id, spaceId: active.spaceId }
    }

    throw new Error(
      '尚未指定 tabId 且没有活跃的 AI 任务空间。请先调用 lucent_use_or_create_task_space 或 lucent_open_tab 打开页面。'
    )
  }

  private guardAgentControl(
    browser: BrowserManager,
    spaceId: string,
    opts: { taskTitle?: string; statusText?: string; mutate?: boolean; forceResetStopped?: boolean }
  ): McpToolExecutionResult | null {
    if (!opts.forceResetStopped && browser.isAgentTaskStopped(spaceId)) {
      return textResult(
        '用户已点击「终止任务」，当前 Agent 控制会话已结束。请向用户汇报当前状态，切勿继续自动操作。',
        '任务已被用户终止',
        { isError: true, spaceId }
      )
    }
    const existing = browser.getAgentControlState(spaceId)
    if (opts.mutate && existing?.mode === 'user-controlling') {
      return textResult(
        '当前页面正由用户手动接管控制中（用户点击了「接管」或正在完成人工操作），请等待用户点击底部「交还给 Agent」后再继续。',
        '用户正在手动接管',
        { status: 'attention', spaceId }
      )
    }
    const spName = browser.getSpaceInfoById(spaceId)?.displayTitle || 'AI 任务空间'
    browser.beginAgentControl(spaceId, {
      source: 'mcp',
      taskTitle: opts.taskTitle || existing?.taskTitle || spName,
      statusText: opts.statusText || 'Agent 正在控制',
      forceResetStopped: opts.forceResetStopped
    })
    return null
  }

  private async ensureViewportMetrics(
    browser: BrowserManager,
    tabId: string,
    wc: Electron.WebContents,
    isBackground: boolean
  ): Promise<void> {
    if (!isBackground) return
    try {
      const w = (await wc.executeJavaScript('window.innerWidth || 0', true)) as number
      if (w < 320) {
        await browser.cdp.sendAgentCdpCommand(tabId, 'Emulation.setDeviceMetricsOverride', {
          width: 1280,
          height: 860,
          deviceScaleFactor: 1,
          mobile: false
        })
      }
    } catch {
      // Ignore if page is mid-navigation
    }
  }

  async executeTool(
    name: string,
    rawArgs: Record<string, unknown> = {}
  ): Promise<McpToolExecutionResult> {
    const browser = this.getPrimaryBrowser()
    const mcpCfg = this.getMcpSettings()
    const args = rawArgs ?? {}

    try {
      switch (name) {
        case 'lucent_list_spaces': {
          const snap = browser.getStateSnapshot()
          const spaces = snap.spaces
            .filter((s) => mcpCfg.allowPersonalTabs || s.isAiTask)
            .map((s) => ({
              id: s.id,
              name: s.name,
              displayTitle: s.displayTitle,
              isActive: s.id === snap.activeSpaceId,
              isAiTask: Boolean(s.isAiTask),
              isolated: s.isolated,
              tabCount: s.tabCount,
              activeTabId: s.activeTabId,
              activeTabUrl: s.activeTabUrl,
              needsAttention: s.needsAttention,
              attentionLabel: s.attentionLabel
            }))
          return textResult(
            JSON.stringify({ activeSpaceId: snap.activeSpaceId, spaces }, null, 2),
            `列出 ${spaces.length} 个空间`,
            { data: { activeSpaceId: snap.activeSpaceId, spaces } }
          )
        }

        case 'lucent_use_or_create_task_space': {
          const spaceName =
            typeof args.name === 'string' && args.name.trim()
              ? args.name.trim()
              : 'AI 任务空间'
          const isolated = Boolean(args.isolatedSession)
          const rawUrl = typeof args.url === 'string' ? args.url.trim() : ''
          const validUrl = rawUrl ? isAllowedNavUrl(rawUrl) : null
          if (rawUrl && !validUrl) {
            return textResult(`不允许的 URL 协议: ${rawUrl}（仅支持 http/https）`, 'URL 校验失败', {
              isError: true
            })
          }

          const snapBefore = browser.getStateSnapshot()
          const existing = snapBefore.spaces.find(
            (s) => s.isAiTask && s.name.toLowerCase() === spaceName.toLowerCase()
          )
          let spaceId: string
          let tabId: string | null = null
          let reused = false

          if (existing) {
            spaceId = existing.id
            reused = true
            tabId = existing.activeTabId
            if (validUrl && tabId) {
              browser.navigate(tabId, validUrl)
              await browser.waitForTabLoad(tabId, 15_000)
            } else if (validUrl) {
              tabId = browser.createTab(validUrl, false, spaceId)
              await browser.waitForTabLoad(tabId, 15_000)
            }
          } else {
            spaceId = browser.createSpace({
              name: spaceName,
              url: validUrl || 'about:blank',
              activate: false,
              isolated,
              isAiTask: true
            })
            const spaceInfo = browser.getSpaceInfoById(spaceId)
            tabId = spaceInfo?.activeTabId ?? null
            if (validUrl && tabId) {
              const ready = browser.ensureTabReadyForAgent(tabId)
              if (ready) {
                await this.ensureViewportMetrics(browser, tabId, ready.wc, ready.isBackground)
              }
              await browser.waitForTabLoad(tabId, 15_000)
            }
          }

          this.lastAiSpaceId = spaceId
          if (tabId) this.lastAiTabId = tabId
          browser.beginAgentControl(spaceId, {
            source: 'mcp',
            taskTitle: spaceName,
            statusText: 'Agent 正在控制',
            forceResetStopped: true
          })
          if (tabId) {
            browser.emitAgentCursor(tabId, { label: '正在浏览网页', kind: 'browse' })
          }
          const finalTab = tabId ? browser.getTabInfoById(tabId) : null
          const payload = {
            spaceId,
            name: spaceName,
            reused,
            isolatedSession: isolated,
            tabId,
            url: finalTab?.url ?? validUrl ?? 'about:blank',
            title: finalTab?.title ?? ''
          }
          return textResult(
            JSON.stringify(payload, null, 2),
            `${reused ? '复用' : '新建'}后台 AI 空间「${spaceName}」`,
            { spaceId, tabId: tabId ?? undefined, data: payload }
          )
        }

        case 'lucent_complete_task_space': {
          const spaceId = String(args.spaceId || '')
          if (!spaceId) {
            return textResult('缺少参数 spaceId', '缺少 spaceId', { isError: true })
          }
          if (!browser.isAiTaskSpace(spaceId)) {
            return textResult(
              `安全保护：空间 ${spaceId} 不是 AI 任务空间，拒绝自动关闭用户个人空间。`,
              '拒绝关闭非 AI 空间',
              { isError: true, spaceId }
            )
          }
          const keepHibernated = Boolean(args.keepHibernated)
          browser.clearAgentControl(spaceId)
          if (keepHibernated) {
            const n = browser.hibernateSpace(spaceId)
            browser.setSpaceAttention(spaceId, false)
            return textResult(
              JSON.stringify({ ok: true, spaceId, action: 'hibernated', hibernatedTabs: n }),
              `休眠 AI 空间 (${n} 页)`,
              { spaceId }
            )
          }
          browser.closeSpace(spaceId)
          if (this.lastAiSpaceId === spaceId) this.lastAiSpaceId = null
          return textResult(
            JSON.stringify({ ok: true, spaceId, action: 'closed' }),
            `已关闭并释放 AI 空间 ${spaceId}`,
            { spaceId }
          )
        }

        case 'lucent_list_tabs': {
          const spaceFilter = typeof args.spaceId === 'string' && args.spaceId.trim() ? args.spaceId.trim() : null
          const snap = browser.getStateSnapshot()
          const tabs = snap.allTabs
            .filter((t) => {
              if (spaceFilter && t.spaceId !== spaceFilter) return false
              if (!mcpCfg.allowPersonalTabs && !browser.isAiTaskSpace(t.spaceId)) return false
              return true
            })
            .map((t) => ({
              id: t.id,
              spaceId: t.spaceId,
              isAiTaskSpace: browser.isAiTaskSpace(t.spaceId),
              isActive: t.id === snap.activeTabId,
              title: t.title,
              url: t.url,
              isLoading: t.isLoading,
              isHibernated: t.isHibernated,
              isInternal: t.isInternal,
              xRayEnabled: t.xRayEnabled
            }))
          return textResult(
            JSON.stringify({ count: tabs.length, tabs }, null, 2),
            `列出 ${tabs.length} 个标签页`,
            { spaceId: spaceFilter ?? undefined, data: { count: tabs.length, tabs } }
          )
        }

        case 'lucent_open_tab': {
          const rawUrl = String(args.url || '')
          const validUrl = isAllowedNavUrl(rawUrl)
          if (!validUrl) {
            return textResult(`无效或不允许的 URL: ${rawUrl}（仅支持 http/https）`, '无效 URL', {
              isError: true
            })
          }
          let targetSpaceId =
            typeof args.spaceId === 'string' && args.spaceId.trim() ? args.spaceId.trim() : ''
          if (targetSpaceId) {
            if (!mcpCfg.allowPersonalTabs && !browser.isAiTaskSpace(targetSpaceId)) {
              return textResult('严格隔离模式不允许在个人空间内新建标签页。', '权限拦截', {
                isError: true
              })
            }
          } else {
            targetSpaceId = this.ensureDefaultTaskSpace(browser)
          }

          // Always activate=false so opening a tab NEVER steals user focus!
          const guardErr = this.guardAgentControl(browser, targetSpaceId, {
            statusText: '正在打开网页...',
            mutate: true
          })
          if (guardErr) return guardErr
          const tabId = browser.createTab(validUrl, false, targetSpaceId)
          this.lastAiSpaceId = targetSpaceId
          this.lastAiTabId = tabId

          const ready = browser.ensureTabReadyForAgent(tabId)
          if (ready) {
            if (args.enableObservability && mcpCfg.exposeXRayAndConsole) {
              await browser.cdp.enableAgentObservability(tabId, true)
            }
            await this.ensureViewportMetrics(browser, tabId, ready.wc, ready.isBackground)
          }

          let loadInfo = { url: validUrl, title: '', timedOut: false }
          if (args.waitUntilLoaded !== false) {
            loadInfo = await browser.waitForTabLoad(tabId, 15_000)
          }
          browser.emitAgentCursor(tabId, { label: '正在浏览网页', kind: 'browse' })
          const tabInfo = browser.getTabInfoById(tabId)
          const payload = {
            tabId,
            spaceId: targetSpaceId,
            url: loadInfo.url || tabInfo?.url || validUrl,
            title: loadInfo.title || tabInfo?.title || '',
            timedOut: loadInfo.timedOut
          }
          return textResult(
            JSON.stringify(payload, null, 2),
            `后台打开 ${validUrl.slice(0, 48)}`,
            { spaceId: targetSpaceId, tabId, data: payload }
          )
        }

        case 'lucent_close_tab': {
          const tabId = String(args.tabId || '')
          const resolved = this.resolveTargetTab(browser, tabId)
          browser.closeTab(resolved.tabId)
          if (this.lastAiTabId === resolved.tabId) this.lastAiTabId = null
          return textResult(
            JSON.stringify({ ok: true, closedTabId: resolved.tabId }),
            `关闭标签 ${resolved.tabId}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId }
          )
        }

        case 'lucent_navigate': {
          const action = String(args.action || 'goto')
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready && action !== 'goto') {
            return textResult('目标标签页为内部页或未就绪，无法执行导航操作。', '导航失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }

          if (action === 'back') {
            browser.goBackTab(resolved.tabId)
          } else if (action === 'forward') {
            browser.goForwardTab(resolved.tabId)
          } else if (action === 'reload') {
            browser.reloadTab(resolved.tabId)
          } else {
            const rawUrl = String(args.url || '')
            const validUrl = isAllowedNavUrl(rawUrl)
            if (!validUrl) {
              return textResult(`无效或不允许的 URL: ${rawUrl}`, '无效 URL', { isError: true })
            }
            browser.navigate(resolved.tabId, validUrl)
          }

          const afterReady = browser.ensureTabReadyForAgent(resolved.tabId)
          if (afterReady) {
            await this.ensureViewportMetrics(
              browser,
              resolved.tabId,
              afterReady.wc,
              afterReady.isBackground
            )
          }
          const loadInfo =
            args.waitUntilLoaded !== false
              ? await browser.waitForTabLoad(resolved.tabId, 15_000)
              : {
                  url: browser.getTabInfoById(resolved.tabId)?.url ?? '',
                  title: browser.getTabInfoById(resolved.tabId)?.title ?? '',
                  timedOut: false
                }
          this.lastAiTabId = resolved.tabId
          browser.emitAgentCursor(resolved.tabId, { label: '正在浏览网页', kind: 'browse' })
          const payload = { tabId: resolved.tabId, spaceId: resolved.spaceId, ...loadInfo }
          return textResult(
            JSON.stringify(payload, null, 2),
            `导航 (${action}) → ${(loadInfo.url || '').slice(0, 44)}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
          )
        }

        case 'lucent_snapshot': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: false
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法快照（内部页或已关闭）。', '快照失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          browser.emitAgentCursor(resolved.tabId, { label: '正在浏览网页', kind: 'browse' })
          const snap = (await ready.wc.executeJavaScript(
            buildSnapshotExecScript({
              selector: typeof args.selector === 'string' ? args.selector : undefined,
              maxElements: typeof args.maxElements === 'number' ? args.maxElements : 180,
              includeText: args.includeText !== false
            }),
            true
          )) as SnapshotResult
          return textResult(
            snap.text,
            `页面快照 (${snap.interactiveCount} 个交互元素)`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: snap }
          )
        }

        case 'lucent_read_page': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: false
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法提取正文（内部页或已关闭）。', '正文提取失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }
          browser.emitAgentCursor(resolved.tabId, { label: '正在阅读页面内容', kind: 'browse' })
          const extracted = await extractPageContent(resolved.tabId, ready.wc)
          const out = `# ${extracted.title}\nURL: ${extracted.url}\nMethod: ${extracted.method}\n\n${extracted.markdown}`
          return textResult(out, `提取正文 (${extracted.markdown.length} 字)`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: extracted
          })
        }

        case 'lucent_screenshot': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法截屏（内部页或已关闭）。', '截屏失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }

          let base64Jpeg = ''
          const fullPage = Boolean(args.fullPage)
          if (!fullPage) {
            // Fast native compositor capture (works on both visible tabs and z-index-0 background AI tabs!)
            const img = await Promise.race([
              ready.wc.capturePage(),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
            ])
            if (img && !img.isEmpty()) {
              const sz = img.getSize()
              const resized = sz.width > 1280 ? img.resize({ width: 1280, quality: 'good' }) : img
              base64Jpeg = resized.toJPEG(80).toString('base64')
            }
          }
          if (!base64Jpeg) {
            const cdpShot = await browser.cdp.sendAgentCdpCommand<{ data?: string }>(
              resolved.tabId,
              'Page.captureScreenshot',
              {
                format: 'jpeg',
                quality: 80,
                captureBeyondViewport: fullPage,
                fromSurface: true
              },
              4500
            )
            base64Jpeg = cdpShot?.data || ''
          }
          if (!base64Jpeg) {
            return textResult('截屏为空（页面可能仍在渲染中，请稍候重试）。', '截屏为空', {
              isError: true,
              tabId: resolved.tabId
            })
          }
          return {
            content: [
              {
                type: 'text',
                text: `已捕获标签 ${resolved.tabId} 画面 (${ready.tab.title || ready.tab.url})`
              },
              { type: 'image', data: base64Jpeg, mimeType: 'image/jpeg' }
            ],
            summary: `视觉截屏 (${Math.round((base64Jpeg.length * 3) / 4 / 1024)} KB)`,
            status: 'ok',
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: { tabId: resolved.tabId, mimeType: 'image/jpeg', bytes: Math.round((base64Jpeg.length * 3) / 4) }
          }
        }

        case 'lucent_click': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可操作。', '点击失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)

          const target = typeof args.target === 'string' ? args.target.trim() : ''
          let clickX = typeof args.x === 'number' ? args.x : undefined
          let clickY = typeof args.y === 'number' ? args.y : undefined
          let domResult: { ok: boolean; error?: string; tag?: string; label?: string; x?: number; y?: number } = {
            ok: true
          }

          if (target) {
            try {
              const pre = (await ready.wc.executeJavaScript(
                buildResolveRectExecScript(target),
                true
              )) as { ok: boolean; x?: number; y?: number; label?: string }
              if (pre?.ok && typeof pre.x === 'number' && typeof pre.y === 'number') {
                const lbl = pre.label ? `正在点击「${pre.label.slice(0, 14)}」` : '正在点击元素'
                browser.emitAgentCursor(resolved.tabId, { x: pre.x, y: pre.y, label: lbl, kind: 'click' })
                await new Promise((r) => setTimeout(r, 240))
              }
            } catch {
              // Proceed
            }
            domResult = (await ready.wc.executeJavaScript(buildClickExecScript(target), true)) as typeof domResult
            if (!domResult.ok) {
              return textResult(domResult.error || `点击失败: ${target}`, `点击失败 ${target}`, {
                isError: true,
                tabId: resolved.tabId
              })
            }
            if (typeof domResult.x === 'number' && typeof domResult.y === 'number') {
              clickX = domResult.x
              clickY = domResult.y
            }
          } else if (typeof clickX === 'number' && typeof clickY === 'number') {
            browser.emitAgentCursor(resolved.tabId, { x: clickX, y: clickY, label: '正在点击页面', kind: 'click' })
            await new Promise((r) => setTimeout(r, 240))
          }

          if ((args.nativeMouse || !target) && typeof clickX === 'number' && typeof clickY === 'number') {
            await browser.withAgentShieldBypass(resolved.tabId, async () => {
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: clickX,
                y: clickY
              })
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: clickX,
                y: clickY,
                button: 'left',
                clickCount: 1
              })
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: clickX,
                y: clickY,
                button: 'left',
                clickCount: 1
              })
            })
          }

          return textResult(
            JSON.stringify({ ...domResult, ok: true, tabId: resolved.tabId, target: target || `${clickX},${clickY}` }),
            `点击 ${target || `(${clickX},${clickY})`}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: domResult }
          )
        }

        case 'lucent_fill': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可操作。', '输入失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          const target = String(args.target || '')
          const value = String(args.value ?? '')
          const submit = Boolean(args.submit)
          try {
            const pre = (await ready.wc.executeJavaScript(
              buildResolveRectExecScript(target),
              true
            )) as { ok: boolean; x?: number; y?: number; label?: string; isPassword?: boolean }
            if (pre?.ok && typeof pre.x === 'number' && typeof pre.y === 'number') {
              const lbl = pre.isPassword
                ? '正在输入安全内容...'
                : pre.label
                  ? `正在填写「${pre.label.slice(0, 14)}」`
                  : '正在输入内容...'
              browser.emitAgentCursor(resolved.tabId, { x: pre.x, y: pre.y, label: lbl, kind: 'fill' })
              await new Promise((r) => setTimeout(r, 210))
            }
          } catch {
            // Proceed
          }
          const res = (await ready.wc.executeJavaScript(
            buildFillExecScript(target, value, submit),
            true
          )) as { ok: boolean; error?: string; tag?: string; label?: string }
          if (!res.ok) {
            return textResult(res.error || `输入失败: ${target}`, `输入失败 ${target}`, {
              isError: true,
              tabId: resolved.tabId
            })
          }
          return textResult(
            JSON.stringify({ ...res, ok: true, tabId: resolved.tabId, target, submitted: submit }),
            `填写 ${target}${submit ? ' + 提交' : ''}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: res }
          )
        }

        case 'lucent_press_key': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可操作。', '按键失败', { isError: true })
          }
          const keyStr = String(args.key || 'Enter')
          browser.emitAgentCursor(resolved.tabId, { label: `正在按键 ${keyStr}`, kind: 'move' })
          const parsed = parseKeyCombo(keyStr)
          ready.wc.sendInputEvent({
            type: 'keyDown',
            keyCode: parsed.keyCode,
            modifiers: parsed.modifiers
          })
          if (parsed.char) {
            ready.wc.sendInputEvent({
              type: 'char',
              keyCode: parsed.char,
              modifiers: parsed.modifiers
            })
          }
          ready.wc.sendInputEvent({
            type: 'keyUp',
            keyCode: parsed.keyCode,
            modifiers: parsed.modifiers
          })
          return textResult(
            JSON.stringify({ ok: true, tabId: resolved.tabId, key: keyStr }),
            `按键 ${keyStr}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId }
          )
        }

        case 'lucent_scroll': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可滚动。', '滚动失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          const direction = (args.direction as 'down' | 'up' | 'top' | 'bottom') || 'down'
          browser.emitAgentCursor(resolved.tabId, {
            label: direction === 'up' || direction === 'top' ? '正在向上滚动浏览' : '正在向下滚动浏览',
            kind: 'scroll'
          })
          await new Promise((r) => setTimeout(r, 120))
          const res = (await ready.wc.executeJavaScript(
            buildScrollExecScript({
              direction,
              amount: typeof args.amount === 'number' ? args.amount : undefined,
              target: typeof args.target === 'string' ? args.target : undefined
            }),
            true
          )) as Record<string, unknown>
          return textResult(JSON.stringify(res), `滚动 (${direction})`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: res
          })
        }

        case 'lucent_wait_for': {
          if (typeof args.delayMs === 'number' && args.delayMs > 0 && !args.selector && !args.text && !args.urlContains) {
            const ms = Math.max(50, Math.min(15_000, Math.round(args.delayMs)))
            await new Promise((r) => setTimeout(r, ms))
            return textResult(JSON.stringify({ ok: true, waitedMs: ms }), `等待 ${ms}ms`)
          }
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可等待。', '等待失败', { isError: true })
          }
          const timeoutMs = Math.max(300, Math.min(30_000, Number(args.timeoutMs) || 8000))
          const urlPart = typeof args.urlContains === 'string' ? args.urlContains : ''
          const sel = typeof args.selector === 'string' ? args.selector : ''
          const txt = typeof args.text === 'string' ? args.text : ''

          // Main-process polling for urlContains so cross-document navigations never orphan executeJavaScript!
          if (urlPart && !sel && !txt) {
            const start = Date.now()
            while (Date.now() - start < timeoutMs) {
              const curUrl = ready.wc.isDestroyed() ? '' : ready.wc.getURL()
              if (curUrl.includes(urlPart) && !ready.wc.isLoadingMainFrame()) {
                const res = { ok: true, elapsedMs: Date.now() - start, url: curUrl }
                return textResult(JSON.stringify(res), `等待 URL 命中 (${res.elapsedMs}ms)`, {
                  spaceId: resolved.spaceId,
                  tabId: resolved.tabId,
                  data: res
                })
              }
              await new Promise((r) => setTimeout(r, 150))
            }
            const res = {
              ok: false,
              timedOut: true,
              elapsedMs: Date.now() - start,
              url: ready.wc.isDestroyed() ? '' : ready.wc.getURL()
            }
            return textResult(JSON.stringify(res), `等待 URL 超时 (${res.elapsedMs}ms)`, {
              isError: true,
              spaceId: resolved.spaceId,
              tabId: resolved.tabId,
              data: res
            })
          }

          const res = (await Promise.race([
            ready.wc.executeJavaScript(
              buildWaitForExecScript({
                selector: sel || undefined,
                text: txt || undefined,
                urlContains: urlPart || undefined,
                timeoutMs
              }),
              true
            ),
            new Promise((resolveTimeout) =>
              setTimeout(
                () =>
                  resolveTimeout({
                    ok: false,
                    timedOut: true,
                    elapsedMs: timeoutMs,
                    url: ready.wc.isDestroyed() ? '' : ready.wc.getURL()
                  }),
                timeoutMs + 1000
              )
            )
          ])) as { ok: boolean; elapsedMs?: number; timedOut?: boolean }
          return textResult(
            JSON.stringify(res),
            res.ok ? `等待命中 (${res.elapsedMs}ms)` : `等待超时 (${res.elapsedMs}ms)`,
            { isError: !res.ok, spaceId: resolved.spaceId, tabId: resolved.tabId, data: res }
          )
        }

        case 'lucent_run_script': {
          const code = String(args.code || '').trim()
          if (!code) {
            return textResult('缺少参数 code', '脚本为空', { isError: true })
          }
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在控制',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法执行脚本。', '脚本执行失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          browser.emitAgentCursor(resolved.tabId, { label: '正在执行自动操作', kind: 'browse' })
          const value = await Promise.race([
            ready.wc.executeJavaScript(buildRunScriptExecScript(code), true),
            new Promise((_, rej) => setTimeout(() => rej(new Error('脚本执行超时 (25s)')), 25_000))
          ])
          const serialized =
            typeof value === 'string'
              ? value
              : JSON.stringify(value === undefined ? { ok: true } : value, null, 2)
          const trimmed =
            serialized.length > 32_000
              ? `${serialized.slice(0, 32_000)}\n...[输出过长已截断]`
              : serialized
          return textResult(trimmed, `页面批量脚本执行完成`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: value
          })
        }

        case 'lucent_console_logs': {
          if (!mcpCfg.exposeXRayAndConsole) {
            return textResult(
              '已在设置中关闭 Console/X-Ray 抓包工具，请在 Lucent 设置 → MCP 控制中心开启。',
              'Console 工具已禁用',
              { isError: true }
            )
          }
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法读取 Console。', 'Console 读取失败', { isError: true })
          }
          await browser.cdp.enableAgentObservability(resolved.tabId, false)
          const snap = browser.cdp.getDevToolsSnapshot(resolved.tabId)
          const level = String(args.level || 'all')
          const limit = Math.max(1, Math.min(150, Number(args.limit) || 50))
          let entries = snap.console
          if (level === 'error') {
            entries = entries.filter((e) => e.level === 'error')
          } else if (level === 'warn') {
            entries = entries.filter((e) => e.level === 'error' || e.level === 'warn')
          }
          entries = entries.slice(-limit)
          if (args.clear) {
            browser.cdp.clearConsole(resolved.tabId)
          }
          return textResult(
            JSON.stringify({ tabId: resolved.tabId, count: entries.length, entries }, null, 2),
            `读取 Console 日志 (${entries.length} 条)`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: entries }
          )
        }

        case 'lucent_network_logs': {
          if (!mcpCfg.exposeXRayAndConsole) {
            return textResult(
              '已在设置中关闭 X-Ray 网络抓包工具，请在 Lucent 设置 → MCP 控制中心开启。',
              'X-Ray 工具已禁用',
              { isError: true }
            )
          }
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法读取网络请求。', '网络日志读取失败', { isError: true })
          }
          await browser.cdp.enableAgentObservability(
            resolved.tabId,
            args.enableXRay !== false
          )

          if (typeof args.requestId === 'string' && args.requestId.trim()) {
            const reqId = args.requestId.trim()
            const bodyRes = await browser.cdp.getNetworkResponseBody(resolved.tabId, reqId)
            return textResult(
              bodyRes.body || '(该请求无响应体或发生在启用监听之前，刷新页面可捕获完整响应体)',
              `读取响应体 ${reqId.slice(0, 14)}`,
              { spaceId: resolved.spaceId, tabId: resolved.tabId, data: bodyRes }
            )
          }

          const dt = browser.cdp.getDevToolsSnapshot(resolved.tabId)
          const xrayItems = browser.cdp.getCaptures(resolved.tabId)
          const urlPattern =
            typeof args.urlPattern === 'string' ? args.urlPattern.trim().toLowerCase() : ''
          const onlyApi = Boolean(args.onlyApi)
          const statusMin = typeof args.statusMin === 'number' ? args.statusMin : 0
          const limit = Math.max(1, Math.min(100, Number(args.limit) || 40))

          let reqs = dt.network
          if (urlPattern) {
            reqs = reqs.filter((r) => r.url.toLowerCase().includes(urlPattern))
          }
          if (onlyApi) {
            reqs = reqs.filter(
              (r) =>
                r.resourceType === 'Fetch' ||
                r.resourceType === 'XHR' ||
                /json|graphql/i.test(r.mimeType || '')
            )
          }
          if (statusMin > 0) {
            reqs = reqs.filter((r) => (r.status || 0) >= statusMin)
          }
          const summaryList = reqs.slice(-limit).map((r) => ({
            requestId: r.requestId,
            method: r.method,
            url: r.url,
            status: r.status,
            resourceType: r.resourceType,
            mimeType: r.mimeType,
            size: r.size,
            durationMs: r.durationMs,
            failed: r.failed,
            errorText: r.errorText
          }))
          const xrayPreview = xrayItems.slice(-10).map((x) => ({
            method: x.method,
            url: x.url,
            status: x.status,
            size: x.size,
            preview: x.preview
          }))
          const payload = {
            tabId: resolved.tabId,
            networkCount: summaryList.length,
            requests: summaryList,
            xRayJsonCaptures: xrayPreview
          }
          return textResult(
            JSON.stringify(payload, null, 2),
            `抓取网络日志 (${summaryList.length} 条 · X-Ray ${xrayPreview.length})`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
          )
        }

        case 'lucent_request_human_attention': {
          let spaceId = typeof args.spaceId === 'string' && args.spaceId.trim() ? args.spaceId.trim() : ''
          if (!spaceId && typeof args.tabId === 'string' && args.tabId.trim()) {
            spaceId = browser.getTabInfoById(args.tabId.trim())?.spaceId ?? ''
          }
          if (!spaceId) {
            spaceId = this.lastAiSpaceId ?? browser.getStateSnapshot().activeSpaceId
          }
          const clear = Boolean(args.clear)
          const label =
            typeof args.label === 'string' && args.label.trim() ? args.label.trim().slice(0, 24) : '需要你处理'
          const message =
            typeof args.message === 'string' && args.message.trim()
              ? args.message.trim()
              : 'AI 任务遇到需要你人工确认或登录的步骤，请按 Alt+S 切到该空间接管。'

          const sp = browser.getSpaceInfoById(spaceId)
          if (clear) {
            browser.handleAgentControlAction(spaceId, 'handback')
          } else {
            browser.requestAgentHumanTakeover(spaceId, message, label, 'mcp')
            if (mcpCfg.notifyOnAttention) {
              browser.sendToast(`AI 空间「${sp?.displayTitle || spaceId}」${label}：${message}`, 'warn')
            }
            if (args.waitForReturn) {
              const waitMs = Math.max(5_000, Math.min(300_000, Number(args.timeoutMs) || 180_000))
              const resumed = await browser.waitForAgentResume(spaceId, waitMs)
              return textResult(
                JSON.stringify({ ok: resumed === 'agent-controlling', spaceId, resumed }),
                resumed === 'agent-controlling'
                  ? '用户已完成人工操作并交还给 Agent'
                  : resumed === 'stopped'
                    ? '用户终止了任务'
                    : '等待用户交还超时',
                {
                  isError: resumed === 'stopped',
                  status: resumed === 'agent-controlling' ? 'ok' : 'attention',
                  spaceId,
                  data: { spaceId, resumed }
                }
              )
            }
          }
          return textResult(
            JSON.stringify({ ok: true, spaceId, needsAttention: !clear, label, message }),
            clear ? `已清除人工介入标记` : `请求人工接管：${label}`,
            { status: clear ? 'ok' : 'attention', spaceId }
          )
        }

        default:
          return textResult(`未知工具: ${name}`, `未知工具 ${name}`, { isError: true })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return textResult(`执行 ${name} 出错: ${msg}`, `${name} 失败: ${msg.slice(0, 48)}`, {
        isError: true
      })
    }
  }
}
