import { nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Context } from '@main/ai-files/operations'
import { fileCommand } from '@main/ai-files/commands'
import { IPC } from '@shared/ipc-channels'
import { captureChrome, captureSurface } from './chrome-capture'
import { existsSync } from 'fs'
import { resolve as resolvePath } from 'path'
import { extractPageContent } from '@main/ai/page-extractor'
import type { BrowserManager } from '@main/window/browser-manager'
import type { WindowRegistry } from '@main/window/window-registry'
import {
  buildAnnotateRefsScript,
  buildClickExecScript,
  buildDragAndDropExecScript,
  buildExtractStructuredScript,
  buildFillExecScript,
  buildFocusForNativeTypeScript,
  buildHoverExecScript,
  buildPageFetchScript,
  buildResolveRectExecScript,
  buildRunScriptExecScript,
  buildScrollExecScript,
  buildSnapshotExecScript,
  buildWaitForExecScript,
  IN_PAGE_AGENT_BOOTSTRAP,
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
        waitUntilLoaded: { type: 'boolean', description: 'Wait for load completion (default true).' },
        returnSnapshot: {
          type: 'boolean',
          description: 'If true, append a compact semantic snapshot right after navigation to save a round-trip.'
        }
      }
    }
  },
  {
    name: 'lucent_snapshot',
    description:
      'Capture a compact Ego-Lite style interactive semantic snapshot with @1, @2, @3 element refs (pierces Shadow DOM & same-origin iframes, prioritizes modals & visible viewport, masks passwords). Supports diff=true (incremental delta, 80%+ token savings) and viewportOnly=true.',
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
        },
        viewportOnly: {
          type: 'boolean',
          description: 'Only include elements currently intersecting the visible viewport (default false).'
        },
        diff: {
          type: 'boolean',
          description: 'Return only added/changed/removed elements compared to previous snapshot on the same URL (saves 80%+ tokens).'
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
      'Capture a visual JPEG screenshot of the tab (works silently even on background AI Task Space tabs). Set annotateRefs=true for Set-of-Mark (@1/@2/@3) visual overlays.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        chrome: { type: 'boolean', description: 'Capture visible Lucent chrome (requires personal tab permission).' },
        save: { type: 'boolean', description: 'Save a JPEG in the task screenshot directory. Off by default.' },
        savePath: { type: 'string', description: 'Optional absolute JPEG or PNG path on an allowed volume.' },
        filename: { type: 'string', description: 'Suggested name for automatic screenshot delivery.' },
        fullPage: {
          type: 'boolean',
          description: 'Attempt full-page capture via CDP when true (default false, viewport only).'
        },
        annotateRefs: {
          type: 'boolean',
          description: 'Temporarily draw crisp @1/@2/@3 Set-of-Mark boxes on interactive elements before capture, then clean up immediately (default false).'
        }
      }
    }
  },
  {
    name: 'lucent_click',
    description:
      'Click, double-click, or right-click an interactive element using an @N ref, text=..., css=..., or (x, y). Protected by Sensitive Action Guard (auto-pauses on pay/delete/transfer actions unless bypassed).',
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
        button: {
          type: 'string',
          enum: ['left', 'right'],
          description: 'Mouse button (default "left").'
        },
        clickCount: {
          type: 'number',
          description: '1 for single click (default), 2 for double-click.'
        },
        nativeMouse: {
          type: 'boolean',
          description: 'Also dispatch native Chromium mouse event via CDP (useful for canvas/complex menus).'
        },
        fastMode: {
          type: 'boolean',
          description: 'Skip visual cursor animation pause (auto-enabled on invisible background AI tabs).'
        },
        returnSnapshot: {
          type: 'boolean',
          description: 'Return an updated snapshot right after clicking (default false).'
        },
        diffSnapshot: {
          type: 'boolean',
          description: 'Return a compact diff snapshot right after clicking (default false).'
        },
        bypassGuard: {
          type: 'boolean',
          description: 'Only set true after explicit user confirmation to bypass Sensitive Action Guard.'
        }
      }
    }
  },
  {
    name: 'lucent_fill',
    description:
      'Fill an input, textarea, contenteditable, or <select> element by @N ref or selector (React/Vue safe). Set useNativeType=true for rich editors (Notion/Feishu/Monaco/Slate) via CDP Input.insertText.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        target: { type: 'string', description: 'Element locator: "@2", "css=input[name=q]", etc.' },
        value: { type: 'string', description: 'Value or select option label to enter.' },
        submit: { type: 'boolean', description: 'Press Enter / submit form after filling (default false).' },
        useNativeType: {
          type: 'boolean',
          description: 'Use CDP Input.insertText for complex rich-text/code editors (auto-used on contenteditable when true).'
        },
        clearFirst: {
          type: 'boolean',
          description: 'Select & clear existing content before native typing (default true).'
        },
        fastMode: {
          type: 'boolean',
          description: 'Skip visual cursor animation pause.'
        },
        returnSnapshot: {
          type: 'boolean',
          description: 'Return an updated snapshot after filling.'
        },
        diffSnapshot: {
          type: 'boolean',
          description: 'Return a compact diff snapshot after filling.'
        }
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
    description:
      'Wait until a selector appears, text becomes visible, URL matches, network becomes idle (networkIdleMs), a specific API response completes (responseUrlContains), or a fixed delay elapses.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        selector: { type: 'string', description: 'CSS selector or @ref to wait for.' },
        text: { type: 'string', description: 'Visible text substring to wait for.' },
        urlContains: { type: 'string', description: 'URL substring to wait for.' },
        networkIdleMs: {
          type: 'number',
          description: 'Wait until 0 in-flight network requests for at least this many ms (e.g. 500).'
        },
        responseUrlContains: {
          type: 'string',
          description: 'Wait until a network request whose URL contains this substring completes.'
        },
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
  },
  {
    name: 'lucent_batch_actions',
    description:
      'Execute an ordered sequence of browser actions (fill, click, hover, press_key, scroll, wait_for, navigate, snapshot) in ONE MCP round-trip (up to 25 steps, fail-fast with step index). Cuts multi-step latency & LLM token cost by 70%+.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        steps: {
          type: 'array',
          description:
            'Ordered list of steps. Each step has { action: "fill"|"click"|"hover"|"press_key"|"scroll"|"wait_for"|"navigate"|"snapshot", ...args }.',
          items: { type: 'object' }
        },
        fastMode: {
          type: 'boolean',
          description: 'Skip visual cursor animation delays between steps (default true).'
        },
        returnSnapshot: {
          type: 'boolean',
          description: 'Append a semantic snapshot after the final step (default false).'
        },
        diffSnapshot: {
          type: 'boolean',
          description: 'Append a compact diff snapshot after the final step (default false).'
        }
      },
      required: ['steps']
    }
  },
  {
    name: 'lucent_hover',
    description:
      'Hover the pointer over an @N ref or selector (dispatches DOM hover + native CDP mouseMoved to reveal dropdown menus, tooltips, and table action bars).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        target: { type: 'string', description: 'Element locator: "@5", "text=更多", or CSS selector.' },
        returnSnapshot: { type: 'boolean', description: 'Append updated snapshot after hover.' },
        diffSnapshot: { type: 'boolean', description: 'Append compact diff snapshot after hover.' }
      },
      required: ['target']
    }
  },
  {
    name: 'lucent_drag_and_drop',
    description:
      'Drag an element from source to destination (dispatches HTML5 Drag & Drop + optional native CDP pointer drag for Kanban cards, sliders, and sortable lists).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        source: { type: 'string', description: 'Source element locator (@N ref or selector).' },
        destination: { type: 'string', description: 'Destination element locator (@N ref or selector).' },
        nativePointer: {
          type: 'boolean',
          description: 'Also perform native CDP mousePressed -> mouseMoved -> mouseReleased drag (default true).'
        }
      },
      required: ['source', 'destination']
    }
  },
  {
    name: 'lucent_handle_dialog',
    description:
      'Configure how native JavaScript alert()/confirm()/prompt() dialogs are handled on a tab (prevents executeJavaScript deadlocks) and read recent dialog history.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        policy: {
          type: 'string',
          enum: ['accept', 'dismiss', 'manual'],
          description: 'Auto-handle policy for future dialogs (default "dismiss").'
        },
        promptText: {
          type: 'string',
          description: 'Default text submitted when policy="accept" on a prompt() dialog.'
        },
        clearHistory: { type: 'boolean', description: 'Clear recorded dialog history after reading.' }
      }
    }
  },
  {
    name: 'lucent_upload_file',
    description:
      'Upload one or more local files directly into an <input type="file"> element (@N ref or CSS selector) via CDP DOM.setFileInputFiles without blocking OS file dialogs.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        target: {
          type: 'string',
          description: 'Target <input type="file"> locator: "@8", "css=input[type=file]", etc. Defaults to first input[type=file].'
        },
        files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of existing absolute local file paths to attach.'
        }
      },
      required: ['files']
    }
  },
  {
    name: 'lucent_storage_plan',
    description: 'List safe internal storage choices and available bytes for this task without writing files.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        purpose: { type: 'string', enum: ['downloads', 'screenshots', 'exports', 'software'] },
        expectedBytes: { type: 'integer', minimum: 0 }
      }
    }
  },
  {
    name: 'lucent_download',
    description: 'Download an HTTP(S) file in the task tab without a save dialog. Use operationId in lucent_downloads. Never installs software.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        url: { type: 'string' },
        requestId: { type: 'string', description: 'Optional stable id for retries of the same request in this task.' },
        preview: { type: 'boolean', description: 'Show storage choices and wait for the user to start, default false.' }
      },
      required: ['url']
    }
  },
  {
    name: 'lucent_software',
    description: 'Inspect or verify Blender on Windows x64. Only request install for an explicit user request. A local user decision is required before installing a verified official portable package.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        product: { type: 'string', enum: ['Blender'] },
        action: { type: 'string', enum: ['inspect', 'install', 'status', 'verify'] },
        downloadId: { type: 'string', description: 'Completed download id from this task for install.' },
        operationId: { type: 'string', description: 'Operation id returned by install for status.' }
      },
      required: ['product', 'action']
    }
  },
  {
    name: 'lucent_downloads',
    description:
      'List only this task’s downloads. Wait by operationId for a specific completed file.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string' },
        operationId: { type: 'string' },
        waitForComplete: {
          type: 'boolean',
          description: 'Wait for one matching task download. Specify operationId when ambiguous.'
        },
        filenameContains: {
          type: 'string',
          description: 'Optional filename substring filter.'
        },
        timeoutMs: {
          type: 'number',
          description: 'Max wait time in ms when waitForComplete=true (default 15000, max 55000).'
        },
        limit: { type: 'number', description: 'Max download entries to return (default 15).' }
      }
    }
  },
  {
    name: 'lucent_extract_table',
    description:
      'Extract structured HTML <table> data or repeating card/list items from the page into clean JSON arrays and optional CSV (optionally saving CSV directly to a local file).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        selector: { type: 'string', description: 'Optional table/container selector or @ref.' },
        mode: {
          type: 'string',
          enum: ['auto', 'table', 'list'],
          description: 'Extraction strategy (default "auto": tables first, then repeating cards/lists).'
        },
        maxRows: { type: 'number', description: 'Max rows/items per table/list (default 120, max 500).' },
        saveCsv: { type: 'boolean', description: 'Save a CSV on an automatically selected internal volume.' },
        saveCsvPath: {
          type: 'string',
          description: 'Optional absolute local path to write the extracted CSV file.'
        }
      }
    }
  },
  {
    name: 'lucent_page_fetch',
    description:
      'Perform an authenticated same-origin fetch() inside the tab’s real logged-in session (inherits cookies & origin). 20x faster than clicking pagination for reading API JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        url: { type: 'string', description: 'Relative path (e.g. "/api/items?page=2") or absolute URL.' },
        method: { type: 'string', description: 'HTTP method (default "GET").' },
        headers: { type: 'object', description: 'Optional request headers.' },
        body: { type: 'string', description: 'Optional request body string (e.g. JSON).' },
        timeoutMs: { type: 'number', description: 'Request timeout in ms (default 12000).' }
      },
      required: ['url']
    }
  },
  {
    name: 'lucent_mock_route',
    description:
      'Lucent DevPowerLab CDP interceptor: list, add/update, toggle, or delete live local JSON Mock rules (e.g. simulate HTTP 500, empty state, custom payload) and sync immediately to the tab.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Optional tabId to sync active mock rules immediately.' },
        action: {
          type: 'string',
          enum: ['list', 'upsert', 'toggle', 'delete'],
          description: 'Mock rule operation (default "list").'
        },
        id: { type: 'string', description: 'Rule ID (for update/toggle/delete).' },
        name: { type: 'string', description: 'Human-readable rule label.' },
        urlPattern: { type: 'string', description: 'URL substring to intercept (e.g. "/api/orders").' },
        status: { type: 'number', description: 'HTTP status code to return (default 200).' },
        contentType: { type: 'string', description: 'Response Content-Type (default "application/json").' },
        body: { type: 'string', description: 'Response body string (JSON/text).' },
        enabled: { type: 'boolean', description: 'Whether rule is active (default true).' }
      }
    }
  },
  {
    name: 'lucent_emulate_device',
    description:
      'Emulate mobile/tablet/desktop viewports, User-Agent, dark/light color scheme, and 3G/offline network throttling on a tab for responsive & QA verification.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        preset: {
          type: 'string',
          enum: ['reset', 'iphone', 'ipad', 'android', 'desktop'],
          description: 'Quick device preset, or "reset" to restore normal rendering.'
        },
        width: { type: 'number', description: 'Custom viewport width.' },
        height: { type: 'number', description: 'Custom viewport height.' },
        mobile: { type: 'boolean', description: 'Enable mobile emulation.' },
        deviceScaleFactor: { type: 'number', description: 'Device pixel ratio (default 2 for mobile, 1 desktop).' },
        userAgent: { type: 'string', description: 'Custom User-Agent override.' },
        networkProfile: {
          type: 'string',
          enum: ['none', 'fast-3g', 'slow-3g', 'offline'],
          description: 'Network throttling profile (default "none").'
        },
        colorScheme: {
          type: 'string',
          enum: ['auto', 'dark', 'light'],
          description: 'Emulate prefers-color-scheme media feature.'
        }
      }
    }
  },
  {
    name: 'lucent_save_page',
    description:
      'Export the tab as a local PDF (via Chromium printToPDF) or save it into Lucent’s anti-404 self-contained offline HTML archive.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'string', description: 'Target tabId.' },
        format: {
          type: 'string',
          enum: ['pdf', 'archive'],
          description: '"pdf" saves a local PDF file; "archive" saves an offline single-file HTML snapshot in Lucent Archive.'
        },
        savePath: {
          type: 'string',
          description: 'Optional absolute destination path for format="pdf" (defaults to a safe task directory).'
        },
        landscape: { type: 'boolean', description: 'Landscape orientation for PDF (default false).' },
        printBackground: { type: 'boolean', description: 'Include CSS backgrounds in PDF (default true).' }
      }
    }
  },
  {
    name: 'lucent_search_memory',
    description:
      'Search Lucent’s local semantic memory (Ollama/ONNX vector + fuzzy search) and browsing history to recall pages the user previously visited (controlled by Settings privacy switch).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Natural language or keyword query.' },
        source: {
          type: 'string',
          enum: ['both', 'semantic', 'history'],
          description: 'Which local store to search (default "both").'
        },
        limit: { type: 'number', description: 'Max items per source (default 10, max 30).' }
      }
    }
  },
  {
    name: 'lucent_bookmarks',
    description:
      'List, search, or save bookmarks in Lucent Browser folders (controlled by Settings privacy switch).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'add', 'remove'],
          description: 'Operation (default "list").'
        },
        query: { type: 'string', description: 'Filter bookmarks by title/url/folder (for action="list").' },
        folder: { type: 'string', description: 'Folder name filter or destination folder (default "默认收藏").' },
        url: { type: 'string', description: 'URL to bookmark (for action="add", defaults to active tab URL).' },
        title: { type: 'string', description: 'Bookmark title (for action="add").' },
        id: { type: 'string', description: 'Bookmark ID (for action="remove").' },
        tabId: { type: 'string', description: 'Optional tabId when adding the current tab as bookmark.' },
        limit: { type: 'number', description: 'Max items returned when listing (default 40).' }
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

const SENSITIVE_ACTION_REGEX =
  /(确认支付|立即支付|去付款|立即付款|确认付款|转账|确认转账|汇款|确认下单|提交订单|删除仓库|永久删除|彻底删除|注销账号|删除账号|解绑|撤回权限|清空数据|confirm\s+pay|pay\s+now|place\s+order|wire\s+transfer|delete\s+(repo|repository|account|project|workspace|organization)|permanently\s+delete|revoke\s+all)/i

const DEVICE_PRESETS: Record<
  string,
  {
    name: string
    width: number
    height: number
    deviceScaleFactor: number
    mobile: boolean
    userAgent: string
  }
> = {
  iphone: {
    name: 'iPhone 15 Pro',
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
  },
  ipad: {
    name: 'iPad Pro 11"',
    width: 834,
    height: 1194,
    deviceScaleFactor: 2,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
  },
  android: {
    name: 'Pixel 8 Pro',
    width: 412,
    height: 915,
    deviceScaleFactor: 2.625,
    mobile: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
  },
  desktop: {
    name: 'Desktop 1440p',
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
    userAgent: ''
  }
}

export class LucentAgentRuntime {
  private lastAiSpaceId: string | null = null
  private lastAiTabId: string | null = null
  private guardPausedSpaces = new Set<string>()

  private ownedSpaces = new Set<string>()
  private closed = false
  private readonly client = randomUUID()

  private fileContext(browser: BrowserManager, target: { tabId: string; spaceId: string }): Context {
    const { tabId, spaceId } = target
    if (this.diagnostic || !this.accessible(spaceId)) throw Error('FILES_UNAVAILABLE')
    if (browser.isAiTaskSpace(spaceId) && !this.ownedSpaces.has(spaceId)) throw Error('SPACE_OWNED')
    if (!browser.isAiTaskSpace(spaceId) && !this.getMcpSettings().allowPersonalTabs) throw Error('PERSONAL_TAB_DENIED')
    const taskId = 'mcp:' + this.client + ':' + spaceId
    return { browser, taskId, tabId, spaceId, source: 'mcp',
      valid: () => !this.closed && this.accessible(spaceId) &&
        (browser.isAiTaskSpace(spaceId) ? this.ownedSpaces.has(spaceId) : !!this.getMcpSettings().allowPersonalTabs) }
  }

  private async arm(browser: BrowserManager, tabId: string, spaceId: string) {
    if (!this.diagnostic) await browser.agentDownloads.arm(this.fileContext(browser, { tabId, spaceId }))
  }

  constructor(
    private registry: WindowRegistry,
    private diagnostic = false,
    private claims = new Map<string, LucentAgentRuntime>()
  ) {}

  private claim(spaceId: string): void {
    this.ownedSpaces.add(spaceId)
    this.claims.set(spaceId, this)
  }

  private accessible(spaceId: string): boolean {
    return !this.claims.has(spaceId) || this.claims.get(spaceId) === this
  }

  disconnect(): void {
    this.closed = true
    for (const id of this.ownedSpaces) this.claims.delete(id)
    for (const browser of this.registry.normalWindows()) {
      for (const id of this.ownedSpaces) {
        if (!browser.isAiTaskSpace(id) || browser.getAgentControlState(id)?.mode === 'user-controlling') continue
        if (!this.diagnostic) browser.agentDownloads.stop(browser, id)
        browser.tasks.progress('mcp:' + this.client + ':' + id, 'stopped', '客户端已断开')
        browser.clearAgentControl(id)
      }
    }
  }

  private shouldUseFastMode(isBackground: boolean, explicitFastMode?: unknown): boolean {
    if (explicitFastMode === true) return true
    if (explicitFastMode === false) return false
    const mcpCfg = this.getMcpSettings()
    return Boolean(isBackground && mcpCfg.fastBackgroundMode !== false)
  }

  private checkSensitiveActionGuard(
    browser: BrowserManager,
    spaceId: string,
    tabId: string,
    tabUrl: string,
    meta: { label?: string; text?: string; href?: string },
    bypassGuard?: boolean
  ): McpToolExecutionResult | null {
    const mcpCfg = this.getMcpSettings()
    if (mcpCfg.sensitiveActionGuard === false || bypassGuard) return null

    const combined = `${meta.label || ''} ${meta.text || ''} ${meta.href || ''}`.trim()
    let matchedReason = ''
    const verbMatch = combined.match(SENSITIVE_ACTION_REGEX)
    if (verbMatch) {
      matchedReason = `高危操作关键词「${verbMatch[1]}」`
    } else if (Array.isArray(mcpCfg.sensitiveDomains) && mcpCfg.sensitiveDomains.length > 0) {
      try {
        const host = new URL(tabUrl).hostname.toLowerCase()
        const hitDomain = mcpCfg.sensitiveDomains.find((d) => {
          const clean = d.trim().toLowerCase()
          return clean && (host === clean || host.endsWith(`.${clean}`))
        })
        if (hitDomain) {
          matchedReason = `受保护敏感域名「${hitDomain}」上的写操作`
        }
      } catch {
        // Ignore invalid URL
      }
    }

    if (!matchedReason) return null

    const desc = `安全护栏已拦截可能的高危操作（${matchedReason} · 目标「${(meta.label || meta.text || '按钮').slice(0, 28)}」）。请核对页面后手动操作，或确认后允许 Agent 继续。`
    this.guardPausedSpaces.add(spaceId)
    browser.requestAgentHumanTakeover(spaceId, desc, '高危确认', 'mcp')
    if (mcpCfg.notifyOnAttention) {
      const sp = browser.getSpaceInfoById(spaceId)
      browser.sendToast(`AI 空间「${sp?.displayTitle || spaceId}」高危确认：${matchedReason}`, 'warn')
    }
    const payload = {
      ok: false,
      blockedBySensitiveGuard: true,
      matchedReason,
      targetLabel: meta.label || meta.text || '',
      url: tabUrl,
      spaceId,
      tabId,
      hint: '已触发高危操作安全护栏并通知用户人工接管。请告知用户核对，或在用户明确同意后传 bypassGuard:true 重试。'
    }
    return textResult(JSON.stringify(payload, null, 2), `安全护栏拦截：${matchedReason}`, {
      status: 'attention',
      spaceId,
      tabId,
      data: payload
    })
  }

  private async maybeCaptureFollowupSnapshot(
    wc: Electron.WebContents,
    wantSnap: boolean,
    wantDiff: boolean
  ): Promise<SnapshotResult | null> {
    if (!wantSnap && !wantDiff) return null
    if (wc.isDestroyed()) return null
    await new Promise((r) => setTimeout(r, 90))
    if (wc.isDestroyed()) return null
    try {
      return (await wc.executeJavaScript(
        buildSnapshotExecScript({ diff: wantDiff, maxElements: 160, includeText: true }),
        true
      )) as SnapshotResult
    } catch {
      return null
    }
  }

  private getPrimaryBrowser(args: Record<string, unknown>): BrowserManager {
    const tab = typeof args.tabId === 'string' ? args.tabId : !args.spaceId && this.lastAiTabId
    const windows = this.registry.normalWindows()
    const target = windows.find(m => tab ? m.getTabInfo(tab) : m.getSpaceInfoById(String(args.spaceId ?? this.lastAiSpaceId))) ?? windows[0]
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
        (s) => this.ownedSpaces.has(s.id) && s.isAiTask && s.name.toLowerCase() === preferredName.trim().toLowerCase()
      )
      if (existingByName) {
        this.lastAiSpaceId = existingByName.id
        return existingByName.id
      }
    }
    if (!preferredName && this.lastAiSpaceId && snap.spaces.some((s) => s.id === this.lastAiSpaceId)) {
      return this.lastAiSpaceId
    }

    const sid = browser.createSpace({
      name: preferredName?.trim() || 'AI 任务空间',
      url: 'about:blank',
      activate: false,
      isolated: false,
      isAiTask: true
    })
    this.claim(sid)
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

    const aiSpace = snap.spaces.find(s => s.isAiTask && this.ownedSpaces.has(s.id))
    if (aiSpace) {
      const aiTab =
        (aiSpace.activeTabId ? snap.allTabs.find((t) => t.id === aiSpace.activeTabId) : null) ??
        snap.allTabs.find((t) => t.spaceId === aiSpace.id)
      if (aiTab) return { tabId: aiTab.id, spaceId: aiSpace.id }
    }

    if (mcpCfg.allowPersonalTabs && snap.activeTabId) {
      const active = snap.allTabs.find((t) => t.id === snap.activeTabId)
      if (active && !browser.isAiTaskSpace(active.spaceId)) return { tabId: active.id, spaceId: active.spaceId }
    }

    throw new Error(
      '尚未指定 tabId 且没有活跃的 AI 任务空间。请先调用 lucent_use_or_create_task_space 或 lucent_open_tab 打开页面。'
    )
  }

  private assertStillAuthorized(browser: BrowserManager, spaceId: string, tabId?: string | null): void {
    if (this.closed) throw Error('SESSION_CLOSED')
    if (!this.accessible(spaceId)) throw Error('SPACE_OWNED')
    if (!browser.getSpaceInfoById(spaceId)) throw Error('SPACE_NOT_FOUND')
    if (tabId && browser.getTabInfo(tabId)?.spaceId !== spaceId) throw Error('TAB_DESTROYED')
    browser.controls.check(spaceId)
  }

  private guardAgentControl(
    browser: BrowserManager,
    spaceId: string,
    opts: { taskTitle?: string; statusText?: string; mutate?: boolean }
  ): McpToolExecutionResult | null {
    if (browser.isAgentTaskStopped(spaceId)) {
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
        { isError: true, status: 'attention', spaceId }
      )
    }
    if (!opts.mutate) return null
    const spName = browser.getSpaceInfoById(spaceId)?.displayTitle || 'AI 任务空间'
    browser.beginAgentControl(spaceId, {
      source: 'mcp',
      taskTitle: opts.taskTitle || existing?.taskTitle || spName,
      statusText: opts.statusText || 'Agent 正在控制'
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

  async executeTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolExecutionResult> {
    if (this.closed) return textResult('SESSION_CLOSED', '连接已关闭', { isError: true })
    if (!this.registry.normalWindows().length) return textResult('NO_NORMAL_WINDOW', '没有普通窗口', { isError: true })
    const browser = this.getPrimaryBrowser(args)
    const tabId = typeof args.tabId === 'string' ? args.tabId : args.spaceId ? null : this.lastAiTabId
    const tab = tabId ? browser.getTabInfo(tabId) : null
    const spaceId = String(args.spaceId || tab?.spaceId || this.lastAiSpaceId || '')
    if (tab && args.spaceId && tab.spaceId !== args.spaceId) {
      return textResult('TARGET_MISMATCH', '空间与目标页不匹配', { isError: true })
    }
    if (spaceId && !this.accessible(spaceId)) {
      return textResult('SPACE_OWNED', '该任务空间由另一个客户端使用', { isError: true })
    }
    const release = tabId ? browser.activity.acquire(tabId) : undefined
    try {
      if (args.spaceId && !browser.getSpaceInfoById(String(args.spaceId))) throw Error('SPACE_NOT_FOUND')
      if (args.tabId && !tab) throw Error('TAB_DESTROYED')
      const readOnly = /^lucent_(snapshot|read_page|screenshot|console_logs|network_logs|extract_table|wait_for|list_tabs|list_spaces|complete_task_space|use_or_create_task_space|search_memory|downloads)$/.test(name)
      const saving = (name === 'lucent_screenshot' && (args.save === true || args.savePath !== undefined)) ||
        (name === 'lucent_extract_table' && (args.saveCsv === true || args.saveCsvPath !== undefined))
      if ((!readOnly || saving) && spaceId && !(args.bypassGuard && this.guardPausedSpaces.has(spaceId))) {
        browser.controls.check(spaceId)
      }
      if (!this.diagnostic && /^(lucent_click|lucent_fill|lucent_press_key|lucent_navigate|lucent_run_script)$/.test(name)) {
        const target = this.resolveTargetTab(browser, typeof args.tabId === 'string' ? args.tabId : undefined)
        if (!args.bypassGuard || !this.guardPausedSpaces.has(target.spaceId)) {
          await this.arm(browser, target.tabId, target.spaceId)
        }
      }
      const result = await this.runTool(browser, name, args)
      if (this.closed) throw Error('SESSION_CLOSED')
      if (result.isError && !result.spaceId && name === 'lucent_use_or_create_task_space') return result
      const sid = result.spaceId || spaceId
      const tid = result.tabId || tabId || ''
      const controlled = browser.getAgentControlState(sid)
      if (sid && !this.diagnostic && !name.startsWith('lucent_list_') &&
          (controlled || name === 'lucent_complete_task_space' || name === 'lucent_screenshot')) {
        const page = browser.getTabInfo(tid)
        const image = result.content.find(c => c.type === 'image')
        const state = controlled?.mode === 'user-controlling' || result.status === 'attention' ? 'waiting' : result.isError ? 'failed' :
          name === 'lucent_complete_task_space' || !controlled ? 'completed' : 'running'
        browser.tasks.record({ id: 'mcp:' + this.client + ':' + sid, source: 'mcp', tabId: tid, spaceId: sid,
          title: browser.getSpaceInfoById(sid)?.name || 'MCP', url: page?.url || '' },
          result.summary, state, image?.type === 'image' ? image.data : undefined)
      }
      return result
    } catch (error) {
      return textResult(String(error), name + ' 失败', { isError: true, spaceId })
    } finally {
      release?.()
    }
  }

  private async runTool(browser: BrowserManager, name: string, args: Record<string, unknown>): Promise<McpToolExecutionResult> {
    const mcpCfg = this.getMcpSettings()

    try {
      switch (name) {
        case 'lucent_list_spaces': {
          const snap = browser.getStateSnapshot()
          const spaces = snap.spaces
            .filter(s => this.accessible(s.id) && (mcpCfg.allowPersonalTabs || s.isAiTask))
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
            (s) => this.ownedSpaces.has(s.id) && s.isAiTask && s.name.toLowerCase() === spaceName.toLowerCase()
          )
          const reused = Boolean(existing)
          const spaceId = existing?.id ?? browser.createSpace({
            name: spaceName, url: 'about:blank', activate: false, isolated, isAiTask: true
          })
          if (!existing) this.claim(spaceId)
          let tabId = browser.getSpaceInfoById(spaceId)?.activeTabId ?? null
          this.assertStillAuthorized(browser, spaceId, tabId)
          browser.beginAgentControl(spaceId, { source: 'mcp', taskTitle: spaceName })
          if (validUrl) {
            if (tabId) {
              await this.arm(browser, tabId, spaceId)
              browser.navigate(tabId, validUrl)
            } else {
              tabId = browser.createTab(validUrl, false, spaceId)
              await this.arm(browser, tabId, spaceId)
            }
            const ready = browser.ensureTabReadyForAgent(tabId)
            if (ready) {
              await this.ensureViewportMetrics(browser, tabId, ready.wc, ready.isBackground)
              this.assertStillAuthorized(browser, spaceId, tabId)
            }
            await browser.waitForTabLoad(tabId, 15_000)
            this.assertStillAuthorized(browser, spaceId, tabId)
          }
          this.lastAiSpaceId = spaceId
          this.lastAiTabId = tabId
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
          this.claims.delete(spaceId)
          this.ownedSpaces.delete(spaceId)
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
          this.guardPausedSpaces.delete(spaceId)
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
              if (!this.accessible(t.spaceId) || (spaceFilter && t.spaceId !== spaceFilter)) return false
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

          this.assertStillAuthorized(browser, targetSpaceId)
          const guardErr = this.guardAgentControl(browser, targetSpaceId, {
            statusText: '正在打开网页...',
            mutate: true
          })
          if (guardErr) return guardErr
          const tabId = browser.createTab(validUrl, false, targetSpaceId)
          await this.arm(browser, tabId, targetSpaceId)

          const ready = browser.ensureTabReadyForAgent(tabId)
          if (ready) {
            if (args.enableObservability && mcpCfg.exposeXRayAndConsole) {
              await browser.cdp.enableAgentObservability(tabId, true)
              this.assertStillAuthorized(browser, targetSpaceId, tabId)
            }
            await this.ensureViewportMetrics(browser, tabId, ready.wc, ready.isBackground)
            this.assertStillAuthorized(browser, targetSpaceId, tabId)
          }

          let loadInfo = { url: validUrl, title: '', timedOut: false }
          if (args.waitUntilLoaded !== false) {
            loadInfo = await browser.waitForTabLoad(tabId, 15_000)
          }
          this.assertStillAuthorized(browser, targetSpaceId, tabId)
          this.lastAiSpaceId = targetSpaceId
          this.lastAiTabId = tabId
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
          this.assertStillAuthorized(browser, resolved.spaceId, resolved.tabId)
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
            if (!browser.goBackTab(resolved.tabId)) throw Error('NAVIGATION_NO_HISTORY')
          } else if (action === 'forward') {
            if (!browser.goForwardTab(resolved.tabId)) throw Error('NAVIGATION_NO_HISTORY')
          } else if (action === 'reload') {
            if (!browser.reloadTab(resolved.tabId)) throw Error('TAB_DESTROYED')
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
            this.assertStillAuthorized(browser, resolved.spaceId, resolved.tabId)
          }
          const loadInfo =
            args.waitUntilLoaded !== false
              ? await browser.waitForTabLoad(resolved.tabId, 15_000)
              : {
                  url: browser.getTabInfoById(resolved.tabId)?.url ?? '',
                  title: browser.getTabInfoById(resolved.tabId)?.title ?? '',
                  timedOut: false
                }
          this.assertStillAuthorized(browser, resolved.spaceId, resolved.tabId)
          const navSnap =
            args.returnSnapshot && afterReady
              ? await this.maybeCaptureFollowupSnapshot(afterReady.wc, true, false)
              : null
          this.assertStillAuthorized(browser, resolved.spaceId, resolved.tabId)
          this.lastAiTabId = resolved.tabId
          browser.emitAgentCursor(resolved.tabId, { label: '正在浏览网页', kind: 'browse' })
          const payload = {
            tabId: resolved.tabId,
            spaceId: resolved.spaceId,
            ...loadInfo,
            ...(navSnap ? { snapshot: navSnap.text, interactiveCount: navSnap.interactiveCount } : {})
          }
          return textResult(
            navSnap ? `${JSON.stringify({ tabId: resolved.tabId, spaceId: resolved.spaceId, ...loadInfo })}\n\n${navSnap.text}` : JSON.stringify(payload, null, 2),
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
              includeText: args.includeText !== false,
              viewportOnly: Boolean(args.viewportOnly),
              diff: Boolean(args.diff)
            }),
            true
          )) as SnapshotResult
          const modeLabel = snap.isDiff
            ? `增量快照 (+${snap.addedCount ?? 0}/~${snap.changedCount ?? 0}/-${snap.removedCount ?? 0})`
            : `页面快照 (${snap.interactiveCount} 个交互元素${args.viewportOnly ? ' · 视口' : ''})`
          return textResult(snap.text, modeLabel, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: snap
          })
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
          const chrome = args.chrome === true || (typeof args.tabId === 'string' && browser.getTabInfo(args.tabId)?.isInternal)
          if (chrome && !mcpCfg.allowPersonalTabs) throw Error('产品界面截图需要开启个人标签访问权限')
          const active = browser.getStateSnapshot()
          const resolved = chrome ? { spaceId: active.activeSpaceId, tabId: active.activeTabId ?? '' }
            : this.resolveTargetTab(browser, typeof args.tabId === 'string' ? args.tabId : undefined)
          if (chrome && args.tabId && args.tabId !== resolved.tabId) throw Error('目标内部页面未显示')
          const ready = chrome ? { wc: browser.chromeView.webContents, isBackground: false,
            tab: { title: 'Lucent', url: 'lucent://chrome' } } : browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法截屏（内部页或已关闭）。', '截屏失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }

          let base64Jpeg = ''
          const fullPage = !chrome && Boolean(args.fullPage)
          const annotateRefs = !chrome && Boolean(args.annotateRefs)
          let annotatedCount = 0
          const release = browser.activity.acquire(resolved.tabId)
          let viewport: { width: number; height: number; dpr: number; hudHidden: boolean; contentHeight: number; contentWidth: number }
          try {
            if (!chrome) ready.wc.send(IPC.PAGE_AGENT_HUD_SUPPRESS, true)
            await new Promise(resolve => setTimeout(resolve, 90))
            viewport = await ready.wc.executeJavaScript(`(() => {
              const hud = document.getElementById('__lucent_agent_hud__')
              return { width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
                contentHeight: Math.max(innerHeight, document.documentElement.scrollHeight),
                contentWidth: Math.max(innerWidth, document.documentElement.scrollWidth),
                hudHidden: !hud || getComputedStyle(hud).display === 'none' }
            })()`)
            if (!viewport.hudHidden) throw Error('HUD_SUPPRESSION_FAILED')
            if (annotateRefs) {
              await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
              const som = (await ready.wc
                .executeJavaScript(buildAnnotateRefsScript(true), true)
                .catch(() => ({ ok: false, count: 0 }))) as { ok?: boolean; count?: number }
              annotatedCount = som?.count ?? 0
              await new Promise((r) => setTimeout(r, 60))
            }

            if (!fullPage) {
              const img = await Promise.race([
                chrome ? captureChrome(ready.wc) : captureSurface(ready.wc),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
              ])
              if (img && !img.isEmpty()) {
                const sz = img.getSize()
                const resized = sz.width > 1280 ? img.resize({ width: 1280, quality: 'good' }) : img
                base64Jpeg = resized.toJPEG(80).toString('base64')
              }
            }
            if (!base64Jpeg && !chrome) {
              const cdpShot = await browser.cdp.sendAgentCdpCommand<{ data?: string }>(
                resolved.tabId,
                'Page.captureScreenshot',
                {
                  format: 'jpeg',
                  quality: 80,
                  ...(fullPage ? { clip: { x: 0, y: 0, width: viewport.contentWidth, height: viewport.contentHeight, scale: 1 } } : {}),
                  captureBeyondViewport: fullPage,
                  fromSurface: true
                },
                4500
              )
              base64Jpeg = cdpShot?.data || ''
            }
          } finally {
            release()
            if (!chrome && !ready.wc.isDestroyed()) ready.wc.send(IPC.PAGE_AGENT_HUD_SUPPRESS, false)
            if (annotateRefs && !ready.wc.isDestroyed()) {
              await ready.wc.executeJavaScript(buildAnnotateRefsScript(false), true).catch(() => {})
            }
          }

          if (!base64Jpeg) {
            return textResult('截屏为空（页面可能仍在渲染中，请稍候重试）。', '截屏为空', {
              isError: true,
              tabId: resolved.tabId
            })
          }
          const bytes = Buffer.from(base64Jpeg, 'base64')
          const { width, height } = nativeImage.createFromBuffer(bytes).getSize()
          if (!width || !height) throw Error('INVALID_JPEG')
          const filename = typeof args.filename === 'string' ? args.filename : ready.tab.title || 'Lucent'
          const png = /\.png$/i.test(typeof args.savePath === 'string' ? args.savePath : filename)
          const delivery = args.save === true || args.savePath !== undefined
            ? await browser.files.save(this.fileContext(browser, resolved),
              png ? nativeImage.createFromBuffer(bytes).toPNG() : bytes, png ? '.png' : '.jpg',
              filename, args.savePath as string | undefined)
            : undefined
          return {
            content: [
              {
                type: 'text',
                text: `已捕获标签 ${resolved.tabId} 画面 (${ready.tab.title || ready.tab.url})${
                  annotateRefs ? ` · 已标注 ${annotatedCount} 个 @N 视觉角标` : ''
                }` + (delivery ? ' · ' + delivery.savePath : '')
              },
              { type: 'image', data: base64Jpeg, mimeType: 'image/jpeg' }
            ],
            summary: `视觉截屏${annotateRefs ? ' (SoM 标注)' : ''} (${Math.round((base64Jpeg.length * 3) / 4 / 1024)} KB)`,
            status: 'ok',
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: {
              tabId: resolved.tabId,
              mimeType: 'image/jpeg',
              ...delivery, savedBytes: delivery?.bytes, bytes: bytes.length, width, height, viewport, dpr: viewport.dpr,
              scaleX: width / (fullPage ? viewport.contentWidth : viewport.width),
              scaleY: height / (fullPage ? viewport.contentHeight : viewport.height),
              annotatedCount
            }
          }
        }

        case 'lucent_click': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          // If the space was paused specifically by Sensitive Action Guard and user confirmed via chat (bypassGuard: true), resume cleanly
          if (args.bypassGuard && this.guardPausedSpaces.has(resolved.spaceId)) {
            this.guardPausedSpaces.delete(resolved.spaceId)
            browser.handleAgentControlAction(resolved.spaceId, 'handback')
            await this.arm(browser, resolved.tabId, resolved.spaceId)
          }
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
          const button: 'left' | 'right' = args.button === 'right' ? 'right' : 'left'
          const clickCount: 1 | 2 = args.clickCount === 2 ? 2 : 1
          const fastMode = this.shouldUseFastMode(ready.isBackground, args.fastMode)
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
              )) as {
                ok: boolean
                x?: number
                y?: number
                label?: string
                text?: string
                href?: string
              }
              if (pre?.ok) {
                const sensitiveErr = this.checkSensitiveActionGuard(
                  browser,
                  resolved.spaceId,
                  resolved.tabId,
                  ready.wc.getURL() || ready.tab.url,
                  pre,
                  Boolean(args.bypassGuard)
                )
                if (sensitiveErr) return sensitiveErr

                if (!fastMode && typeof pre.x === 'number' && typeof pre.y === 'number') {
                  const lbl = pre.label ? `正在点击「${pre.label.slice(0, 14)}」` : '正在点击元素'
                  browser.emitAgentCursor(resolved.tabId, { x: pre.x, y: pre.y, label: lbl, kind: 'click' })
                  await new Promise((r) => setTimeout(r, 200))
                }
              }
            } catch (error) {
              throw new Error('TARGET_RESOLUTION_FAILED: ' + String(error))
            }
            browser.controls.check(resolved.spaceId)
            domResult = await ready.wc.executeJavaScript(args.nativeMouse
              ? buildResolveRectExecScript(target)
              : buildClickExecScript(target, { button, clickCount }), true)
            if (!domResult.ok && target.startsWith('@')) throw Error('STALE_REFERENCE: ' + target)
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
          } else if (!fastMode && typeof clickX === 'number' && typeof clickY === 'number') {
            browser.emitAgentCursor(resolved.tabId, { x: clickX, y: clickY, label: '正在点击页面', kind: 'click' })
            await new Promise((r) => setTimeout(r, 200))
          }

          if ((args.nativeMouse || !target) && (!Number.isFinite(clickX) || !Number.isFinite(clickY))) {
            throw Error('INVALID_COORDINATES')
          }
          browser.controls.check(resolved.spaceId)
          if ((args.nativeMouse || !target) && typeof clickX === 'number' && typeof clickY === 'number') {
            await browser.withAgentShieldBypass(resolved.tabId, async () => {
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: clickX,
                y: clickY
              })
              for (let c = 1; c <= clickCount; c++) {
                await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                  type: 'mousePressed',
                  x: clickX,
                  y: clickY,
                  button,
                  clickCount: c
                })
                await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                  type: 'mouseReleased',
                  x: clickX,
                  y: clickY,
                  button,
                  clickCount: c
                })
              }
            })
          }

          const followSnap = await this.maybeCaptureFollowupSnapshot(
            ready.wc,
            Boolean(args.returnSnapshot),
            Boolean(args.diffSnapshot)
          )
          const resPayload = {
            ...domResult,
            ok: true,
            tabId: resolved.tabId,
            target: target || `${clickX},${clickY}`,
            button,
            clickCount,
            ...(followSnap ? { snapshot: followSnap.text } : {})
          }
          return textResult(
            followSnap ? `${JSON.stringify({ ...domResult, ok: true, tabId: resolved.tabId, target: target || `${clickX},${clickY}` })}\n\n${followSnap.text}` : JSON.stringify(resPayload),
            `${button === 'right' ? '右键' : clickCount === 2 ? '双击' : '点击'} ${target || `(${clickX},${clickY})`}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: resPayload }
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
          const fastMode = this.shouldUseFastMode(ready.isBackground, args.fastMode)
          const clearFirst = args.clearFirst !== false
          let useNativeType = Boolean(args.useNativeType)

          try {
            const pre = (await ready.wc.executeJavaScript(
              buildResolveRectExecScript(target),
              true
            )) as {
              ok: boolean
              x?: number
              y?: number
              label?: string
              isPassword?: boolean
              isContentEditable?: boolean
            }
            if (pre?.ok) {
              if (!fastMode && typeof pre.x === 'number' && typeof pre.y === 'number') {
                const lbl = pre.isPassword
                  ? '正在输入安全内容...'
                  : pre.label
                    ? `正在填写「${pre.label.slice(0, 14)}」`
                    : '正在输入内容...'
                browser.emitAgentCursor(resolved.tabId, { x: pre.x, y: pre.y, label: lbl, kind: 'fill' })
                await new Promise((r) => setTimeout(r, 180))
              }
            }
          } catch (error) {
            throw new Error('TARGET_RESOLUTION_FAILED: ' + String(error))
          }
          browser.controls.check(resolved.spaceId)
          let res: { ok: boolean; error?: string; tag?: string; label?: string; nativeType?: boolean }
          if (useNativeType) {
            const focused = (await ready.wc.executeJavaScript(
              buildFocusForNativeTypeScript(target, clearFirst),
              true
            )) as { ok: boolean; error?: string; tag?: string; label?: string }
            if (!focused.ok) {
              return textResult(focused.error || `输入失败: ${target}`, `输入失败 ${target}`, {
                isError: true,
                tabId: resolved.tabId
              })
            }
            if (clearFirst) {
              const modKey = process.platform === 'darwin' ? 'meta' : 'control'
              ready.wc.sendInputEvent({ type: 'keyDown', keyCode: 'A', modifiers: [modKey] })
              ready.wc.sendInputEvent({ type: 'keyUp', keyCode: 'A', modifiers: [modKey] })
              ready.wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' })
              ready.wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' })
            }
            await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.insertText', { text: value })
            if (submit) {
              ready.wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
              ready.wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
            }
            res = { ok: true, tag: focused.tag, label: focused.label, nativeType: true }
          } else {
            res = (await ready.wc.executeJavaScript(
              buildFillExecScript(target, value, submit),
              true
            )) as { ok: boolean; error?: string; tag?: string; label?: string }
          }

          if (!res.ok) {
            return textResult(res.error || `输入失败: ${target}`, `输入失败 ${target}`, {
              isError: true,
              tabId: resolved.tabId
            })
          }
          const followSnap = await this.maybeCaptureFollowupSnapshot(
            ready.wc,
            Boolean(args.returnSnapshot),
            Boolean(args.diffSnapshot)
          )
          const payload = {
            ...res,
            ok: true,
            tabId: resolved.tabId,
            target,
            submitted: submit,
            ...(followSnap ? { snapshot: followSnap.text } : {})
          }
          return textResult(
            followSnap ? `${JSON.stringify({ ...res, ok: true, tabId: resolved.tabId, target, submitted: submit })}\n\n${followSnap.text}` : JSON.stringify(payload),
            `填写 ${target}${useNativeType ? ' (原生键入)' : ''}${submit ? ' + 提交' : ''}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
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
          const networkIdleMs =
            typeof args.networkIdleMs === 'number' && args.networkIdleMs > 0
              ? Math.max(150, Math.min(10_000, Math.round(args.networkIdleMs)))
              : 0
          const responseUrlContains =
            typeof args.responseUrlContains === 'string'
              ? args.responseUrlContains.trim().toLowerCase()
              : ''

          if (
            typeof args.delayMs === 'number' &&
            args.delayMs > 0 &&
            !args.selector &&
            !args.text &&
            !args.urlContains &&
            !networkIdleMs &&
            !responseUrlContains
          ) {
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

          // Main-process smart network waiting (networkIdleMs or responseUrlContains)
          if (networkIdleMs > 0 || responseUrlContains) {
            await browser.cdp.enableAgentObservability(resolved.tabId, Boolean(responseUrlContains))
            const start = Date.now()
            let idleSince = 0
            while (Date.now() - start < timeoutMs) {
              const stats = browser.cdp.getNetworkActivityStats(resolved.tabId)
              if (responseUrlContains) {
                const hit = [...stats.entries]
                  .reverse()
                  .find(
                    (e) =>
                      e.finished &&
                      e.url.toLowerCase().includes(responseUrlContains) &&
                      (e.startTime >= start - 1500 || e.startTime + (e.durationMs || 0) >= start)
                  )
                if (hit) {
                  const res = {
                    ok: true,
                    elapsedMs: Date.now() - start,
                    matchedRequest: {
                      requestId: hit.requestId,
                      url: hit.url,
                      status: hit.status,
                      durationMs: hit.durationMs
                    }
                  }
                  return textResult(JSON.stringify(res), `等待接口完成 (${res.elapsedMs}ms)`, {
                    spaceId: resolved.spaceId,
                    tabId: resolved.tabId,
                    data: res
                  })
                }
              } else if (networkIdleMs > 0) {
                if (stats.inFlightCount === 0 && !ready.wc.isLoadingMainFrame()) {
                  if (!idleSince) idleSince = Date.now()
                  if (Date.now() - idleSince >= networkIdleMs) {
                    const res = { ok: true, elapsedMs: Date.now() - start, networkIdleMs }
                    return textResult(JSON.stringify(res), `网络已空闲 (${res.elapsedMs}ms)`, {
                      spaceId: resolved.spaceId,
                      tabId: resolved.tabId,
                      data: res
                    })
                  }
                } else {
                  idleSince = 0
                }
              }
              await new Promise((r) => setTimeout(r, 100))
            }
            const res = { ok: false, timedOut: true, elapsedMs: Date.now() - start }
            return textResult(JSON.stringify(res), `网络等待超时 (${res.elapsedMs}ms)`, {
              isError: true,
              spaceId: resolved.spaceId,
              tabId: resolved.tabId,
              data: res
            })
          }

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
          const code = String(args.code ?? args.script ?? '').trim()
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
          if (value && typeof value === 'object' && 'ok' in value && value.ok === false) {
            return textResult(JSON.stringify(value), '脚本返回失败', { isError: true, data: value })
          }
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
                  isError: resumed !== 'agent-controlling',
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

        case 'lucent_batch_actions': {
          const rawSteps = Array.isArray(args.steps)
            ? args.steps
            : Array.isArray(args.actions)
              ? args.actions
              : []
          const steps = (rawSteps as Array<Record<string, unknown>>).slice(0, 25)
          if (steps.length === 0) {
            return textResult('steps 不能为空数组', '批量动作参数为空', { isError: true })
          }
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const fastMode = args.fastMode !== false
          const stepResults: Array<{ step: number; action: string; ok: boolean; summary: string; data?: unknown }> = []
          const allowedMap: Record<string, string> = {
            click: 'lucent_click',
            fill: 'lucent_fill',
            hover: 'lucent_hover',
            press_key: 'lucent_press_key',
            scroll: 'lucent_scroll',
            wait_for: 'lucent_wait_for',
            navigate: 'lucent_navigate',
            snapshot: 'lucent_snapshot',
            drag_and_drop: 'lucent_drag_and_drop'
          }

          for (let i = 0; i < steps.length; i++) {
            browser.controls.check(resolved.spaceId)
            const st = steps[i] || {}
            const action = String(st.action || '').trim().toLowerCase()
            const toolName = allowedMap[action]
            if (!toolName) {
              const payload = {
                ok: false,
                failedStep: i,
                error: `不支持的批量动作类型: ${action}`,
                results: stepResults
              }
              return textResult(JSON.stringify(payload, null, 2), `批量动作第 ${i + 1} 步无效`, {
                isError: true,
                spaceId: resolved.spaceId,
                tabId: resolved.tabId,
                data: payload
              })
            }
            const stepArgs: Record<string, unknown> = {
              ...st,
              tabId: typeof st.tabId === 'string' ? st.tabId : resolved.tabId,
              ...(action === 'click' || action === 'fill' ? { fastMode } : {})
            }
            delete stepArgs.action
            const r = await this.executeTool(toolName, stepArgs)
            stepResults.push({
              step: i,
              action,
              ok: !r.isError && r.status !== 'attention',
              summary: r.summary,
              data: r.data
            })
            if (r.isError || r.status === 'attention') {
              const payload = {
                ok: false,
                stoppedAtStep: i,
                status: r.status,
                reason: r.content[0]?.type === 'text' ? r.content[0].text : r.summary,
                results: stepResults
              }
              return textResult(JSON.stringify(payload, null, 2), `批量动作在第 ${i + 1}/${steps.length} 步停止`, {
                isError: r.isError,
                status: r.status,
                spaceId: resolved.spaceId,
                tabId: resolved.tabId,
                data: payload
              })
            }
          }

          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          const followSnap = ready
            ? await this.maybeCaptureFollowupSnapshot(
                ready.wc,
                Boolean(args.returnSnapshot),
                Boolean(args.diffSnapshot)
              )
            : null
          const payload = {
            ok: true,
            tabId: resolved.tabId,
            executedSteps: stepResults.length,
            results: stepResults,
            ...(followSnap ? { snapshot: followSnap.text } : {})
          }
          return textResult(
            followSnap
              ? `${JSON.stringify({ ok: true, tabId: resolved.tabId, executedSteps: stepResults.length, results: stepResults })}\n\n${followSnap.text}`
              : JSON.stringify(payload, null, 2),
            `批量执行完成 (${stepResults.length} 步)`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
          )
        }

        case 'lucent_hover': {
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
            return textResult('目标标签页不可操作。', '悬停失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          const target = String(args.target || '').trim()
          const res = (await ready.wc.executeJavaScript(buildHoverExecScript(target), true)) as {
            ok: boolean
            error?: string
            x?: number
            y?: number
            label?: string
          }
          if (!res.ok) {
            return textResult(res.error || `悬停失败: ${target}`, `悬停失败 ${target}`, {
              isError: true,
              tabId: resolved.tabId
            })
          }
          if (typeof res.x === 'number' && typeof res.y === 'number') {
            browser.emitAgentCursor(resolved.tabId, {
              x: res.x,
              y: res.y,
              label: res.label ? `正在悬停「${res.label.slice(0, 14)}」` : '正在悬停元素',
              kind: 'move'
            })
            await browser.withAgentShieldBypass(resolved.tabId, async () => {
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: res.x,
                y: res.y
              })
            })
          }
          const followSnap = await this.maybeCaptureFollowupSnapshot(
            ready.wc,
            Boolean(args.returnSnapshot),
            Boolean(args.diffSnapshot)
          )
          const payload = { ...res, tabId: resolved.tabId, target, ...(followSnap ? { snapshot: followSnap.text } : {}) }
          return textResult(
            followSnap ? `${JSON.stringify({ ...res, tabId: resolved.tabId, target })}\n\n${followSnap.text}` : JSON.stringify(payload),
            `悬停 ${target}`,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
          )
        }

        case 'lucent_drag_and_drop': {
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
            return textResult('目标标签页不可操作。', '拖拽失败', { isError: true })
          }
          await this.ensureViewportMetrics(browser, resolved.tabId, ready.wc, ready.isBackground)
          const source = String(args.source || '').trim()
          const destination = String(args.destination ?? args.target ?? '').trim()
          const res = (await ready.wc.executeJavaScript(
            buildDragAndDropExecScript(source, destination),
            true
          )) as {
            ok: boolean
            error?: string
            from?: { x: number; y: number }
            to?: { x: number; y: number }
          }
          if (!res.ok) {
            return textResult(res.error || '拖拽失败', '拖拽失败', { isError: true, tabId: resolved.tabId })
          }
          if (args.nativePointer !== false && res.from && res.to) {
            const { from, to } = res
            await browser.withAgentShieldBypass(resolved.tabId, async () => {
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: from.x,
                y: from.y
              })
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: from.x,
                y: from.y,
                button: 'left',
                clickCount: 1
              })
              const steps = 6
              for (let s = 1; s <= steps; s++) {
                await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                  type: 'mouseMoved',
                  x: Math.round(from.x + ((to.x - from.x) * s) / steps),
                  y: Math.round(from.y + ((to.y - from.y) * s) / steps),
                  buttons: 1
                })
              }
              await browser.cdp.sendAgentCdpCommand(resolved.tabId, 'Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: to.x,
                y: to.y,
                button: 'left',
                clickCount: 1
              })
            })
          }
          return textResult(JSON.stringify({ ...res, tabId: resolved.tabId }), `拖拽 ${source} → ${destination}`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: res
          })
        }

        case 'lucent_handle_dialog': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          if (args.policy === 'status') {
            const history = browser.cdp.getDialogEvents(resolved.tabId, Boolean(args.clearHistory))
            const payload = { ok: true, tabId: resolved.tabId, history }
            return textResult(JSON.stringify(payload, null, 2), `读取弹窗历史 (${history.length} 条)`, {
              spaceId: resolved.spaceId,
              tabId: resolved.tabId,
              data: payload
            })
          }
          const policy =
            args.policy === 'accept' || args.policy === 'manual' ? args.policy : 'dismiss'
          const promptText = typeof args.promptText === 'string' ? args.promptText : ''
          const cfgRes = await browser.cdp.configureDialogPolicy(resolved.tabId, policy, promptText)
          const history = args.clearHistory
            ? browser.cdp.getDialogEvents(resolved.tabId, true)
            : cfgRes.history
          const payload = { ok: cfgRes.ok, tabId: resolved.tabId, policy: cfgRes.policy, history }
          return textResult(JSON.stringify(payload, null, 2), `弹窗策略: ${policy} (历史 ${history.length} 条)`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: payload
          })
        }

        case 'lucent_upload_file': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
            statusText: 'Agent 正在上传文件',
            mutate: true
          })
          if (guardErr) return guardErr
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可上传文件。', '上传失败', { isError: true })
          }
          const rawFiles = Array.isArray(args.files)
            ? (args.files as unknown[]).map((f) => String(f || '').trim()).filter(Boolean)
            : []
          if (rawFiles.length === 0) {
            return textResult('请提供至少一个本地文件路径 (files)。', '缺少文件路径', { isError: true })
          }
          const absFiles: string[] = []
          for (const f of rawFiles) {
            const p = resolvePath(f)
            if (!existsSync(p)) {
              return textResult(`本地文件不存在: ${p}`, '文件不存在', { isError: true })
            }
            absFiles.push(p)
          }
          const target =
            typeof args.target === 'string' && args.target.trim()
              ? args.target.trim()
              : 'css=input[type="file"]'
          const resolveExpr = `(() => { ${IN_PAGE_AGENT_BOOTSTRAP}; return window.__lucentAgent.ref(${JSON.stringify(target)}); })()`
          const upRes = await browser.cdp.setFileInputFiles(resolved.tabId, resolveExpr, absFiles)
          if (!upRes.ok) {
            return textResult(upRes.error || '文件注入失败', '文件上传失败', {
              isError: true,
              tabId: resolved.tabId
            })
          }
          const payload = { ok: true, tabId: resolved.tabId, target, files: absFiles, count: absFiles.length }
          return textResult(JSON.stringify(payload, null, 2), `已注入 ${absFiles.length} 个上传文件`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: payload
          })
        }

        case 'lucent_storage_plan':
        case 'lucent_download':
        case 'lucent_software':
        case 'lucent_downloads': {
          const resolved = this.resolveTargetTab(browser, typeof args.tabId === 'string' ? args.tabId : undefined)
          const ctx = this.fileContext(browser, resolved)
          if (name === 'lucent_download' || name === 'lucent_software' && args.action === 'install') {
            const blocked = this.guardAgentControl(browser, resolved.spaceId, { mutate: true })
            if (blocked) return blocked
          }
          const data = await fileCommand(ctx, name, args)
          const failed = 'stage' in data && data.stage === 'failed'
          const attention = 'stage' in data && (data.stage === 'permit' || data.stage === 'takeover')
          return textResult(JSON.stringify(data, null, 2), '本机文件任务 · ' + name, {
            ...resolved, data, isError: failed, status: failed ? 'error' : attention ? 'attention' : 'ok'
          })
        }

        case 'lucent_extract_table': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法抽取表格。', '表格抽取失败', { isError: true })
          }
          const mode = args.mode === 'table' || args.mode === 'list' ? args.mode : 'auto'
          const maxRows = typeof args.maxRows === 'number' ? args.maxRows : 120
          const extracted = (await ready.wc.executeJavaScript(
            buildExtractStructuredScript({
              selector: typeof args.selector === 'string' ? args.selector : undefined,
              mode,
              maxRows
            }),
            true
          )) as {
            url: string
            title: string
            tableCount: number
            listCount: number
            tables: Array<{ headers: string[]; rowCount: number; rows: Record<string, string>[] }>
            lists: Array<{ itemCount: number; items: Array<{ title: string; text: string; href: string }> }>
            csv: string
          }
          let savedCsvPath: string | null = null
          if ((args.saveCsvPath !== undefined || args.saveCsv === true) && extracted.csv) {
            const result = await browser.files.save(this.fileContext(browser, resolved),
              Buffer.from('\uFEFF' + extracted.csv), '.csv', extracted.title || '表格', args.saveCsvPath as string | undefined)
            savedCsvPath = result.savePath
          }
          const payload = { ...extracted, savedCsvPath }
          const summaryText = `抽取结构化数据 (${extracted.tableCount} 表格 / ${extracted.listCount} 列表${savedCsvPath ? ' · 已导出 CSV' : ''})`
          const serialized = JSON.stringify(payload, null, 2)
          return textResult(
            serialized.length > 48_000 ? serialized.slice(0, 48_000) + '\n...[已截断]' : serialized,
            summaryText,
            { spaceId: resolved.spaceId, tabId: resolved.tabId, data: payload }
          )
        }

        case 'lucent_page_fetch': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页不可发起同源请求。', '同源请求失败', { isError: true })
          }
          const url = String(args.url || '').trim()
          if (!url) {
            return textResult('缺少参数 url', '缺少 url', { isError: true })
          }
          const method = typeof args.method === 'string' ? args.method.toUpperCase() : 'GET'
          if (method !== 'GET' && method !== 'HEAD') {
            const guardErr = this.guardAgentControl(browser, resolved.spaceId, {
              statusText: 'Agent 正在调用接口',
              mutate: true
            })
            if (guardErr) return guardErr
          }
          const res = (await ready.wc.executeJavaScript(
            buildPageFetchScript({
              url,
              method,
              headers:
                args.headers && typeof args.headers === 'object'
                  ? (args.headers as Record<string, string>)
                  : undefined,
              body: typeof args.body === 'string' ? args.body : undefined,
              timeoutMs: typeof args.timeoutMs === 'number' ? args.timeoutMs : 12_000
            }),
            true
          )) as { ok: boolean; status: number; durationMs?: number; error?: string }
          const serialized = JSON.stringify(res, null, 2)
          return textResult(
            serialized.length > 48_000 ? serialized.slice(0, 48_000) + '\n...[已截断]' : serialized,
            `同源请求 ${method} ${url.slice(0, 32)} → HTTP ${res.status}`,
            { isError: !res.ok && res.status === 0, spaceId: resolved.spaceId, tabId: resolved.tabId, data: res }
          )
        }

        case 'lucent_mock_route': {
          const action =
            args.action === 'upsert' || args.action === 'toggle' || args.action === 'delete'
              ? args.action
              : 'list'
          let resultPayload: unknown
          if (action === 'upsert') {
            const urlPattern = String(args.urlPattern || '').trim()
            if (!urlPattern) {
              return textResult('action="upsert" 需要提供 urlPattern', '缺少 urlPattern', { isError: true })
            }
            resultPayload = browser.devPowerLab.upsertMock({
              id: typeof args.id === 'string' ? args.id : undefined,
              name: typeof args.name === 'string' ? args.name : urlPattern.slice(0, 28),
              urlPattern,
              status: typeof args.status === 'number' ? args.status : 200,
              contentType:
                typeof args.contentType === 'string' ? args.contentType : 'application/json',
              body: typeof args.body === 'string' ? args.body : '{"mocked":true}',
              enabled: args.enabled !== false
            })
          } else if (action === 'toggle') {
            const id = String(args.id || '').trim()
            if (!id) return textResult('缺少规则 id', '缺少 id', { isError: true })
            resultPayload = browser.devPowerLab.toggleMock(id)
          } else if (action === 'delete') {
            const id = String(args.id || '').trim()
            if (!id) return textResult('缺少规则 id', '缺少 id', { isError: true })
            resultPayload = browser.devPowerLab.deleteMock(id)
          } else {
            resultPayload = browser.devPowerLab.listMocks()
          }

          // Sync immediately to target tab (or active AI tab) when modifying rules
          if (action !== 'list') {
            try {
              const resolved = this.resolveTargetTab(
                browser,
                typeof args.tabId === 'string' ? args.tabId : undefined
              )
              const wc = browser.getTabWebContents(resolved.tabId)
              if (wc) await browser.devPowerLab.syncMocksToWebContents(wc)
            } catch {
              // Optional sync if no tab open yet
            }
          }
          const payload = { ok: true, action, result: resultPayload, allMocks: browser.devPowerLab.listMocks() }
          return textResult(JSON.stringify(payload, null, 2), `接口 Mock (${action})`, { data: payload })
        }

        case 'lucent_emulate_device': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法仿真设备。', '设备仿真失败', { isError: true })
          }
          const presetKey = typeof args.preset === 'string' ? args.preset.trim().toLowerCase() : ''
          if (presetKey === 'reset') {
            await browser.devPowerLab.resetDeviceEmulation(ready.wc)
            await browser.cdp.setColorSchemeEmulation(resolved.tabId, 'auto')
            if (ready.isBackground) {
              await browser.cdp
                .sendAgentCdpCommand(resolved.tabId, 'Emulation.setDeviceMetricsOverride', {
                  width: 1280,
                  height: 860,
                  deviceScaleFactor: 1,
                  mobile: false
                })
                .catch(() => {})
            }
            return textResult(
              JSON.stringify({ ok: true, tabId: resolved.tabId, preset: 'reset' }),
              '已重置设备仿真',
              { spaceId: resolved.spaceId, tabId: resolved.tabId }
            )
          }
          const preset = DEVICE_PRESETS[presetKey]
          const networkProfile: 'online' | 'fast-3g' | 'slow-3g' | 'offline' =
            args.networkProfile === 'fast-3g' ||
            args.networkProfile === 'slow-3g' ||
            args.networkProfile === 'offline'
              ? args.networkProfile
              : 'online'
          const cfg = {
            presetId: presetKey || 'custom',
            label: preset?.name || 'Custom',
            width: typeof args.width === 'number' ? args.width : preset?.width ?? 393,
            height: typeof args.height === 'number' ? args.height : preset?.height ?? 852,
            deviceScaleFactor:
              typeof args.deviceScaleFactor === 'number'
                ? args.deviceScaleFactor
                : preset?.deviceScaleFactor ?? 2,
            mobile: typeof args.mobile === 'boolean' ? args.mobile : preset?.mobile ?? true,
            userAgent: typeof args.userAgent === 'string' ? args.userAgent : preset?.userAgent ?? '',
            networkProfile
          }
          const ok = await browser.devPowerLab.applyDeviceEmulation(ready.wc, cfg)
          if (args.colorScheme === 'dark' || args.colorScheme === 'light' || args.colorScheme === 'auto') {
            await browser.cdp.setColorSchemeEmulation(resolved.tabId, args.colorScheme)
          }
          const payload = { ok, tabId: resolved.tabId, config: cfg, colorScheme: args.colorScheme || 'auto' }
          return textResult(JSON.stringify(payload, null, 2), `设备仿真: ${cfg.label} (${cfg.width}x${cfg.height})`, {
            isError: !ok,
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: payload
          })
        }

        case 'lucent_save_page': {
          const resolved = this.resolveTargetTab(
            browser,
            typeof args.tabId === 'string' ? args.tabId : undefined
          )
          const ready = browser.ensureTabReadyForAgent(resolved.tabId)
          if (!ready) {
            return textResult('目标标签页无法保存导出。', '页面保存失败', { isError: true })
          }
          const format = args.format === 'archive' ? 'archive' : 'pdf'
          if (format === 'archive') {
            const ctx = this.fileContext(browser, resolved)
            await browser.files.ready(ctx)
            const archived = await browser.archive.saveActiveTab(resolved.tabId, ctx)
            return textResult(JSON.stringify({ ok: true, format: 'archive', item: archived }, null, 2), `已离线归档: ${archived.title.slice(0, 24)}`, {
              spaceId: resolved.spaceId,
              tabId: resolved.tabId,
              data: archived
            })
          }
          const pdfBuf = await ready.wc.printToPDF({
            landscape: Boolean(args.landscape),
            printBackground: args.printBackground !== false
          })
          const safeTitle = (ready.tab.title || 'lucent-page').replace(/[\\/:*?"<>|]/g, '_').slice(0, 48)
          const { savePath: destPath } = await browser.files.save(this.fileContext(browser, resolved),
            pdfBuf, '.pdf', safeTitle, args.savePath as string | undefined)
          const payload = { ok: true, format: 'pdf', savePath: destPath, bytes: pdfBuf.length }
          return textResult(JSON.stringify(payload, null, 2), `导出 PDF (${Math.round(pdfBuf.length / 1024)} KB)`, {
            spaceId: resolved.spaceId,
            tabId: resolved.tabId,
            data: payload
          })
        }

        case 'lucent_search_memory': {
          if (mcpCfg.exposeMemoryAndBookmarks === false) {
            return textResult(
              '已在设置中关闭向 MCP 开放本地语义记忆与书签权限，请在 Lucent 设置 → MCP 控制中心开启。',
              '记忆权限已禁用',
              { isError: true }
            )
          }
          const query = typeof args.query === 'string' ? args.query.trim() : ''
          const source =
            args.source === 'semantic' || args.source === 'history' ? args.source : 'both'
          const limit = Math.max(1, Math.min(30, Number(args.limit) || 10))
          const semantic =
            source === 'both' || source === 'semantic'
              ? await browser.semanticMemory.search(query, this.registry.services.settings.get(), limit)
              : []
          const history =
            source === 'both' || source === 'history'
              ? browser.data.listHistory(query).slice(0, limit)
              : []
          const payload = { query, semanticCount: semantic.length, historyCount: history.length, semantic, history }
          return textResult(
            JSON.stringify(payload, null, 2),
            `检索记忆 (语义 ${semantic.length} / 历史 ${history.length})`,
            { data: payload }
          )
        }

        case 'lucent_bookmarks': {
          if (mcpCfg.exposeMemoryAndBookmarks === false) {
            return textResult(
              '已在设置中关闭向 MCP 开放本地语义记忆与书签权限，请在 Lucent 设置 → MCP 控制中心开启。',
              '书签权限已禁用',
              { isError: true }
            )
          }
          const action = args.action === 'add' || args.action === 'remove' ? args.action : 'list'
          if (action === 'add') {
            let url = typeof args.url === 'string' ? args.url.trim() : ''
            let title = typeof args.title === 'string' ? args.title.trim() : ''
            if (!url) {
              const resolved = this.resolveTargetTab(
                browser,
                typeof args.tabId === 'string' ? args.tabId : undefined
              )
              const info = browser.getTabInfoById(resolved.tabId)
              url = info?.url || ''
              if (!title) title = info?.title || url
            }
            if (!url) return textResult('缺少书签 url', '添加书签失败', { isError: true })
            const folder = typeof args.folder === 'string' && args.folder.trim() ? args.folder.trim() : '默认收藏'
            if (!browser.data.isBookmarked(url)) {
              browser.data.toggleBookmark(url, title || url, undefined, folder)
              browser.broadcastBookmarks()
            }
            const savedBookmark = browser.data.listBookmarks().find((b) => b.url === url)
            const payload = {
              ok: true,
              action: 'add',
              id: savedBookmark?.id,
              bookmark: savedBookmark ?? null,
              url,
              title: title || url,
              folder
            }
            return textResult(JSON.stringify(payload, null, 2), `已收藏书签至「${folder}」`, { data: payload })
          }
          if (action === 'remove') {
            const id = String(args.id || '').trim()
            if (!id) return textResult('缺少书签 id', '删除书签失败', { isError: true })
            browser.data.removeBookmark(id)
            browser.broadcastBookmarks()
            return textResult(JSON.stringify({ ok: true, action: 'remove', id }), '已删除书签')
          }
          const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
          const folderFilter = typeof args.folder === 'string' ? args.folder.trim().toLowerCase() : ''
          const limit = Math.max(1, Math.min(100, Number(args.limit) || 40))
          let list = browser.data.listBookmarks()
          if (folderFilter) {
            list = list.filter((b) => (b.folder || '默认收藏').toLowerCase().includes(folderFilter))
          }
          if (q) {
            list = list.filter(
              (b) =>
                b.title.toLowerCase().includes(q) ||
                b.url.toLowerCase().includes(q) ||
                (b.folder || '').toLowerCase().includes(q)
            )
          }
          const items = list.slice(0, limit)
          const payload = { count: items.length, total: list.length, bookmarks: items }
          return textResult(JSON.stringify(payload, null, 2), `查询书签 (${items.length} 条)`, { data: payload })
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
