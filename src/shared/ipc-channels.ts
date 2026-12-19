export const IPC = {
  // Window & Layout
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE_TOGGLE: 'window:maximize-toggle',
  WINDOW_CLOSE: 'window:close',
  WINDOW_FULLSCREEN_TOGGLE: 'window:fullscreen-toggle',
  WINDOW_NEW: 'window:new',
  WINDOW_NEW_INCOGNITO: 'window:new-incognito',
  LAYOUT_SET_SIDEBAR: 'layout:set-sidebar',
  LAYOUT_SET_LEFT_RAIL: 'layout:set-left-rail',
  LAYOUT_SET_MODE: 'layout:set-mode',
  LAYOUT_SET_DEVTOOLS: 'layout:set-devtools',
  LAYOUT_RESIZE_LIVE: 'layout:resize-live',
  STATE_GET: 'state:get',
  STATE_UPDATED: 'state:updated',
  AI_TASKS_UPDATED: 'ai:tasks-updated',

  // Tabs & Navigation
  TAB_CREATE: 'tab:create',
  TAB_SWITCH: 'tab:switch',
  TAB_CLOSE: 'tab:close',
  TAB_CLOSE_OTHERS: 'tab:close-others',
  TAB_CLOSE_RIGHT: 'tab:close-right',
  TAB_DUPLICATE: 'tab:duplicate',
  TAB_TOGGLE_PIN: 'tab:toggle-pin',
  TAB_TOGGLE_MUTE: 'tab:toggle-mute',
  TAB_HIBERNATE: 'tab:hibernate',
  TAB_HIBERNATE_OTHERS: 'tab:hibernate-others',
  TAB_REOPEN_CLOSED: 'tab:reopen-closed',
  TAB_REORDER: 'tab:reorder',
  TAB_DETACH_WINDOW: 'tab:detach-window',
  TAB_CYCLE: 'tab:cycle',
  TAB_SWITCH_INDEX: 'tab:switch-index',
  TAB_SAVE_AS: 'tab:save-as',
  TAB_EXPORT_PDF: 'tab:export-pdf',
  TAB_VIEW_SOURCE: 'tab:view-source',
  TAB_TOGGLE_PIP: 'tab:toggle-pip',

  // Tab Groups & Auto-Organize
  TAB_GROUP_CREATE: 'tab-group:create',
  TAB_GROUP_UPDATE: 'tab-group:update',
  TAB_GROUP_TOGGLE_COLLAPSE: 'tab-group:toggle-collapse',
  TAB_GROUP_ASSIGN_TAB: 'tab-group:assign-tab',
  TAB_GROUP_NEW_TAB: 'tab-group:new-tab',
  TAB_GROUP_UNGROUP: 'tab-group:ungroup',
  TAB_GROUP_CLOSE: 'tab-group:close',
  TAB_GROUP_HIBERNATE: 'tab-group:hibernate',
  TAB_GROUP_AUTO_BY_DOMAIN: 'tab-group:auto-by-domain',
  TAB_DEDUPLICATE: 'tab:deduplicate',

  // Spaces & Mission Control Overview
  SPACES_SET_OVERVIEW: 'spaces:set-overview',
  SPACES_SET_OVERVIEW_MODE: 'spaces:set-overview-mode',
  SPACES_CREATE: 'spaces:create',
  SPACES_SWITCH: 'spaces:switch',
  SPACES_RENAME: 'spaces:rename',
  SPACES_CLOSE: 'spaces:close',
  SPACES_HIBERNATE: 'spaces:hibernate',
  SPACES_SET_ATTENTION: 'spaces:set-attention',
  SPACES_GET_THUMBNAILS: 'spaces:get-thumbnails',
  SPACES_THUMBNAIL_UPDATED: 'spaces:thumbnail-updated',
  SPACES_ALT_CYCLE: 'spaces:alt-cycle',
  SPACES_ALT_RELEASE: 'spaces:alt-release',

  // Tab Deck Visual Manager & Batch Operations
  TABS_GET_THUMBNAILS: 'tabs:get-thumbnails',
  TABS_THUMBNAIL_UPDATED: 'tabs:thumbnail-updated',
  TABS_BATCH_CLOSE: 'tabs:batch-close',
  TABS_BATCH_HIBERNATE: 'tabs:batch-hibernate',
  TABS_BATCH_GROUP: 'tabs:batch-group',
  TABS_BATCH_MOVE_SPACE: 'tabs:batch-move-space',

  // Split View & Shift-Click Peek Preview
  SPLIT_SET: 'split:set',
  SPLIT_SWAP: 'split:swap',
  SPLIT_CLOSE: 'split:close',
  PEEK_OPEN: 'peek:open',
  PEEK_CLOSE: 'peek:close',
  PEEK_PROMOTE: 'peek:promote',
  PEEK_RELOAD: 'peek:reload',

  // Session Templates & Ad/Tracker Shield
  SESSION_TEMPLATES_LIST: 'session:templates-list',
  SESSION_TEMPLATES_SAVE: 'session:templates-save',
  SESSION_TEMPLATES_APPLY: 'session:templates-apply',
  SESSION_TEMPLATES_DELETE: 'session:templates-delete',
  ADBLOCK_TOGGLE_SITE: 'adblock:toggle-site',

  // Immersive Reader, Bilingual Translate & Mouse Gestures
  PAGE_TOGGLE_READER: 'page:toggle-reader',
  PAGE_TOGGLE_TRANSLATE: 'page:toggle-translate',
  TRANSLATE_CACHE_STATS: 'page:translate-cache-stats',
  TRANSLATE_CACHE_CLEAR: 'page:translate-cache-clear',
  PAGE_MOUSE_GESTURE: 'page:mouse-gesture',

  // Local Semantic History Memory
  SEMANTIC_SEARCH: 'semantic:search',
  SEMANTIC_STATS: 'semantic:stats',
  SEMANTIC_CLEAR: 'semantic:clear',

  // AI Webpage Autopilot (CDP Agent)
  AUTOPILOT_START: 'autopilot:start',
  AUTOPILOT_STOP: 'autopilot:stop',
  AUTOPILOT_EVENT: 'autopilot:event',

  // Clip Notes & Side Scratchpad
  NOTES_LIST: 'notes:list',
  NOTES_CREATE: 'notes:create',
  NOTES_UPDATE: 'notes:update',
  NOTES_DELETE: 'notes:delete',
  NOTES_UPDATED: 'notes:updated',
  TAB_CONTEXT_MENU: 'tab:context-menu',
  BROWSER_APP_MENU: 'browser:app-menu',
  NAVIGATION_HINT: 'navigation:hint',
  TAB_NAVIGATE: 'tab:navigate',
  TAB_OMNIBOX_SUBMIT: 'tab:omnibox-submit',
  TAB_BACK: 'tab:back',
  TAB_FORWARD: 'tab:forward',
  TAB_RELOAD: 'tab:reload',
  TAB_STOP: 'tab:stop',
  TAB_DEVTOOLS: 'tab:devtools',
  TAB_DEVTOOLS_NATIVE: 'tab:devtools-native',
  TAB_PRINT: 'tab:print',
  TAB_ZOOM: 'tab:zoom',

  // Find in Page
  FIND_OPEN: 'find:open',
  FIND_QUERY: 'find:query',
  FIND_NEXT: 'find:next',
  FIND_STOP: 'find:stop',

  // Bookmarks, History, Downloads & Privacy
  BOOKMARKS_LIST: 'bookmarks:list',
  BOOKMARKS_TOGGLE: 'bookmarks:toggle',
  BOOKMARKS_REMOVE: 'bookmarks:remove',
  BOOKMARKS_UPDATE: 'bookmarks:update',
  BOOKMARKS_IMPORT_HTML: 'bookmarks:import-html',
  BOOKMARKS_EXPORT_HTML: 'bookmarks:export-html',
  BOOKMARKS_BAR_TOGGLE: 'bookmarks:bar-toggle',
  BOOKMARKS_UPDATED: 'bookmarks:updated',

  HISTORY_LIST: 'history:list',
  HISTORY_REMOVE: 'history:remove',
  HISTORY_CLEAR: 'history:clear',

  DOWNLOADS_LIST: 'downloads:list',
  DOWNLOADS_UPDATED: 'downloads:updated',
  DOWNLOADS_PAUSE_TOGGLE: 'downloads:pause-toggle',
  DOWNLOADS_CANCEL: 'downloads:cancel',
  DOWNLOADS_OPEN_FILE: 'downloads:open-file',
  DOWNLOADS_SHOW_FOLDER: 'downloads:show-folder',
  DOWNLOADS_CLEAR_FINISHED: 'downloads:clear-finished',
  DOWNLOADS_OPEN_DIR: 'downloads:open-dir',

  // Privacy & Encrypted Password Vault (DPAPI + 2FA TOTP + Autofill)
  PRIVACY_CLEAR_DATA: 'privacy:clear-data',

  VAULT_STATUS: 'vault:status',
  VAULT_LIST: 'vault:list',
  VAULT_UPSERT: 'vault:upsert',
  VAULT_DELETE: 'vault:delete',
  VAULT_REVEAL: 'vault:reveal',
  VAULT_TOTP_CODE: 'vault:totp-code',
  VAULT_TOTP_PREVIEW: 'vault:totp-preview',
  VAULT_GENERATE_PASSWORD: 'vault:generate-password',
  VAULT_SET_MASTER_PASSWORD: 'vault:set-master-password',
  VAULT_UNLOCK: 'vault:unlock',
  VAULT_LOCK: 'vault:lock',
  VAULT_SET_AUTO_LOCK: 'vault:set-auto-lock',
  VAULT_REMOVE_NEVER_SAVE: 'vault:remove-never-save',
  VAULT_IMPORT_CSV: 'vault:import-csv',
  VAULT_EXPORT_CSV: 'vault:export-csv',
  VAULT_FILL_ACTIVE: 'vault:fill-active',
  VAULT_UPDATED: 'vault:updated',

  PAGE_PASSWORD_SUBMITTED: 'page:password-submitted',
  PAGE_PASSWORD_OPEN_POPOVER: 'page:password-open-popover',
  PAGE_PASSWORD_INPUT_FOCUS: 'page:password-input-focus',
  PAGE_PASSWORD_INPUT_BLUR: 'page:password-input-blur',
  PAGE_PASSWORD_INPUT_KEY: 'page:password-input-key',
  PAGE_PASSWORD_FILL: 'page:password-fill',

  // Memory Saver & Performance Telemetry
  MEMORY_GET_METRICS: 'memory:get-metrics',
  MEMORY_BOOST: 'memory:boost',

  // CDP Network X-Ray & Built-in Liquid Glass DevTools
  XRAY_TOGGLE: 'xray:toggle',
  XRAY_GET_ITEMS: 'xray:get-items',
  XRAY_CLEAR: 'xray:clear',

  DEVTOOLS_ATTACH: 'devtools:attach',
  DEVTOOLS_SNAPSHOT: 'devtools:snapshot',
  DEVTOOLS_EVENT: 'devtools:event',
  DEVTOOLS_CONSOLE_EVAL: 'devtools:console-eval',
  DEVTOOLS_CONSOLE_CLEAR: 'devtools:console-clear',
  DEVTOOLS_NETWORK_BODY: 'devtools:network-body',
  DEVTOOLS_NETWORK_CLEAR: 'devtools:network-clear',
  DEVTOOLS_DOM_ROOT: 'devtools:dom-root',
  DEVTOOLS_DOM_EXPAND: 'devtools:dom-expand',
  DEVTOOLS_DOM_SEARCH: 'devtools:dom-search',
  DEVTOOLS_DOM_DETAILS: 'devtools:dom-details',
  DEVTOOLS_DOM_HIGHLIGHT: 'devtools:dom-highlight',
  DEVTOOLS_DOM_SET_STYLE: 'devtools:dom-set-style',
  DEVTOOLS_DOM_DELETE: 'devtools:dom-delete',
  DEVTOOLS_PICKER_TOGGLE: 'devtools:picker-toggle',
  DEVTOOLS_STORAGE_GET: 'devtools:storage-get',
  DEVTOOLS_STORAGE_DELETE: 'devtools:storage-delete',

  // Page Extraction & Overlay (Selection Pill, Command Palette, Studio, Find Bar, Context Menus, Popovers)
  PAGE_EXTRACT: 'page:extract',
  PAGE_SELECTION_SHOW: 'page:selection-show',
  PAGE_SELECTION_CLEAR: 'page:selection-clear',
  OVERLAY_UPDATE: 'overlay:update',
  APPEARANCE: 'ui:appearance',
  SET_SCENE_MOTION: 'ui:scene-motion',
  OVERLAY_SHOW_COMMAND: 'overlay:show-command',
  OVERLAY_SHOW_STUDIO: 'overlay:show-studio',
  OVERLAY_SHOW_BOOKMARKS: 'overlay:show-bookmarks',
  OVERLAY_SHOW_DOWNLOADS: 'overlay:show-downloads',
  OVERLAY_SHOW_HISTORY: 'overlay:show-history',
  OVERLAY_SHOW_MEMORY: 'overlay:show-memory',
  OVERLAY_SHOW_PASSWORDS: 'overlay:show-passwords',
  OVERLAY_SHOW_TABS: 'overlay:show-tabs',
  OVERLAY_SHOW_GROUP_EDITOR: 'overlay:show-group-editor',
  OVERLAY_SELECTION_ACTION: 'overlay:selection-action',
  OVERLAY_COMMAND_EXECUTE: 'overlay:command-execute',
  OVERLAY_CONTEXT_SELECT: 'overlay:context-select',
  OVERLAY_POPOVER_ACTION: 'overlay:popover-action',
  OVERLAY_DISMISS: 'overlay:dismiss',
  CHROME_SELECTION_ACTION: 'chrome:selection-action',
  CHROME_OMNIBOX_ASK: 'chrome:omnibox-ask',
  CHROME_FOCUS_OMNIBOX: 'chrome:focus-omnibox',
  CHROME_VISION_ANALYZE: 'chrome:vision-analyze',
  CHROME_TOAST: 'chrome:toast',

  // Tri-Brain AI Runtime
  AI_CHAT_START: 'ai:chat-start',
  AI_CHAT_STOP: 'ai:chat-stop',
  AI_CHAT_STREAM: 'ai:chat-stream',

  // Omnibox Autocomplete, Site Permissions, Media, Autofill Profiles, Extensions & Default Browser
  NEW_TAB_MATCHES: 'newtab:matches',
  OMNIBOX_SUGGEST: 'omnibox:suggest',
  OMNIBOX_SHOW_SUGGEST: 'omnibox:show-suggest',
  OMNIBOX_HIDE_SUGGEST: 'omnibox:hide-suggest',
  OVERLAY_SHOW_SITE_INFO: 'overlay:show-site-info',
  OVERLAY_SHOW_MEDIA: 'overlay:show-media',

  AUTOFILL_UPDATED: 'autofill-updated',
  AUTOFILL_LIST: 'autofill:list',
  AUTOFILL_UPSERT: 'autofill:upsert',
  AUTOFILL_DELETE: 'autofill:delete',
  AUTOFILL_FILL_ACTIVE: 'autofill:fill-active',
  PAGE_AUTOFILL_PROFILE: 'page:autofill-profile',

  EXTENSIONS_LIST: 'extensions:list',
  EXTENSIONS_INSTALL_DIALOG: 'extensions:install-dialog',
  EXTENSIONS_INSTALL_PATH: 'extensions:install-path',
  EXTENSIONS_TOGGLE: 'extensions:toggle',
  EXTENSIONS_REMOVE: 'extensions:remove',
  EXTENSIONS_OPEN_POPUP: 'extensions:open-popup',
  EXTENSIONS_UPDATED: 'extensions:updated',

  APP_DEFAULT_BROWSER_STATUS: 'app:default-browser-status',
  APP_SET_DEFAULT_BROWSER: 'app:set-default-browser',

  // Local MCP Server & Agent Bridge
  MCP_RUN_DIAGNOSTICS: 'mcp:run-diagnostics',
  AI_TASK_EVIDENCE: 'ai:task-evidence',
  AI_FILE_ACTION: 'ai:file-action',
  MCP_STATUS: 'mcp:status',
  MCP_STATUS_UPDATED: 'mcp:status-updated',
  MCP_ROTATE_TOKEN: 'mcp:rotate-token',
  MCP_CLEAR_ACTIVITY: 'mcp:clear-activity',
  MCP_INSTALL_SKILL: 'mcp:install-skill',

  // Agent Live Takeover HUD & Virtual Cursor
  PAGE_AGENT_HUD_SUPPRESS: 'page:agent-hud-suppress',
  PAGE_AGENT_CONTROL_STATE: 'page:agent-control-state',
  PAGE_AGENT_CURSOR_ACTION: 'page:agent-cursor-action',
  PAGE_AGENT_SHIELD_BYPASS: 'page:agent-shield-bypass',
  PAGE_AGENT_CONTROL_ACTION: 'page:agent-control-action',
  AGENT_CONTROL_ACTION: 'agent-control:action',

  // AI Power Suite (v1.1.0): Deep Research, Data Extractor, AI Watch, Workflows, Ghost Writer, Video Digest, Vibe-Mods, Memory Recall
  DEEP_RESEARCH_START: 'ai:deep-research-start',
  DEEP_RESEARCH_STOP: 'ai:deep-research-stop',
  DEEP_RESEARCH_EVENT: 'ai:deep-research-event',
  DEEP_RESEARCH_EXPORT_MD: 'ai:deep-research-export-md',

  DATA_EXTRACT_RUN: 'ai:data-extract-run',
  DATA_EXTRACT_EXPORT: 'ai:data-extract-export',

  WATCH_LIST: 'ai:watch-list',
  WATCH_UPSERT: 'ai:watch-upsert',
  WATCH_DELETE: 'ai:watch-delete',
  WATCH_TOGGLE: 'ai:watch-toggle',
  WATCH_CHECK_NOW: 'ai:watch-check-now',
  WATCH_UPDATED: 'ai:watch-updated',

  WORKFLOW_UPDATED: 'ai:workflow-updated',
  WORKFLOW_LIST: 'ai:workflow-list',
  WORKFLOW_SAVE: 'ai:workflow-save',
  WORKFLOW_DELETE: 'ai:workflow-delete',
  WORKFLOW_RECORD_START: 'ai:workflow-record-start',
  WORKFLOW_RECORD_STOP: 'ai:workflow-record-stop',
  WORKFLOW_RECORD_STATUS: 'ai:workflow-record-status',
  WORKFLOW_SAVE_LAST_AUTOPILOT: 'ai:workflow-save-last-autopilot',
  WORKFLOW_RUN: 'ai:workflow-run',
  WORKFLOW_STOP: 'ai:workflow-stop',
  WORKFLOW_EVENT: 'ai:workflow-event',
  PAGE_WORKFLOW_RECORD_STATE: 'page:workflow-record-state',
  PAGE_WORKFLOW_RECORD_STEP: 'page:workflow-record-step',

  INLINE_WRITER_GENERATE: 'ai:inline-writer-generate',
  SMART_FORM_FILL: 'ai:smart-form-fill',
  PAGE_GHOST_WRITER_REQUEST: 'page:ghost-writer-request',
  PAGE_GHOST_WRITER_RESULT: 'page:ghost-writer-result',
  PAGE_GHOST_WRITER_SMART_FILL: 'page:ghost-writer-smart-fill',

  VIDEO_DIGEST_RUN: 'ai:video-digest-run',
  VIDEO_DIGEST_ASK: 'ai:video-digest-ask',
  VIDEO_SEEK: 'ai:video-seek',

  PAGE_MOD_LIST: 'ai:page-mod-list',
  PAGE_MOD_GENERATE: 'ai:page-mod-generate',
  PAGE_MOD_TOGGLE: 'ai:page-mod-toggle',
  PAGE_MOD_DELETE: 'ai:page-mod-delete',
  PAGE_MOD_UPDATED: 'ai:page-mod-updated',

  // Proactive Semantic Memory Recall
  MEMORY_RECALL_GET: 'ai:memory-recall-get',
  MEMORY_RECALL_UPDATED: 'ai:memory-recall-updated',

  // Ultimate Power Suite (v1.2.0) — 16 Features
  // #1 Screenshot & Long Capture
  SCREENSHOT_CAPTURE: 'tools:screenshot-capture',
  SCREENSHOT_COPY_IMAGE: 'tools:screenshot-copy-image',
  SCREENSHOT_SAVE_IMAGE: 'tools:screenshot-save-image',

  // #2 Drop Shelf & Clipboard History
  SHELF_LIST: 'tools:shelf-list',
  SHELF_ADD: 'tools:shelf-add',
  SHELF_REMOVE: 'tools:shelf-remove',
  SHELF_CLEAR: 'tools:shelf-clear',
  SHELF_COPY: 'tools:shelf-copy',
  SHELF_UPDATED: 'tools:shelf-updated',

  // #3 Multi-Tile Workspace (2/3/4 panes + presets)
  TILE_SET_LAYOUT: 'tools:tile-set-layout',
  TILE_LIST_PRESETS: 'tools:tile-list-presets',
  TILE_SAVE_PRESET: 'tools:tile-save-preset',
  TILE_DELETE_PRESET: 'tools:tile-delete-preset',

  // #4 Mini-Window (Always-on-Top PiP Web) & Boss Key / Shortcuts
  MINI_WINDOW_OPEN: 'tools:mini-window-open',
  SHORTCUTS_GET: 'tools:shortcuts-get',
  SHORTCUTS_SAVE: 'tools:shortcuts-save',

  // #5 Read-It-Later & Anti-404 Offline Archive
  ARCHIVE_LIST: 'tools:archive-list',
  ARCHIVE_SAVE_ACTIVE: 'tools:archive-save-active',
  ARCHIVE_OPEN: 'tools:archive-open',
  ARCHIVE_TOGGLE_READ: 'tools:archive-toggle-read',
  ARCHIVE_DELETE: 'tools:archive-delete',

  // #6 Per-Space Proxy
  SPACE_PROXY_SET: 'tools:space-proxy-set',

  // #7 Account Containers (Multi-Account Colored Tabs)
  CONTAINER_LIST: 'tools:container-list',
  CONTAINER_UPSERT: 'tools:container-upsert',
  CONTAINER_DELETE: 'tools:container-delete',
  CONTAINER_OPEN_TAB: 'tools:container-open-tab',

  // #8 Privacy Shield & Auto Cookie Dismiss
  PRIVACY_SHIELD_GET: 'tools:privacy-shield-get',
  PRIVACY_SHIELD_SAVE: 'tools:privacy-shield-save',
  PAGE_PRIVACY_SHIELD_CONFIG: 'page:privacy-shield-config',
  PAGE_PRIVACY_SHIELD_HIT: 'page:privacy-shield-hit',

  // #9 Per-Tab Volume Boost (0-300%) & Per-Site Speed Memory
  MEDIA_SET_VOLUME: 'tools:media-set-volume',
  MEDIA_SET_SPEED: 'tools:media-set-speed',
  MEDIA_GET_PREFS: 'tools:media-get-prefs',

  // #10 Read Aloud TTS
  TTS_EXTRACT_BLOCKS: 'tools:tts-extract-blocks',
  TTS_HIGHLIGHT_BLOCK: 'tools:tts-highlight-block',

  // #11 Built-in RSS / Atom Reader + AI Morning Brief
  RSS_UPDATED: 'tools:rss-updated',
  RSS_LIST: 'tools:rss-list',
  RSS_ADD_FEED: 'tools:rss-add-feed',
  RSS_DISCOVER_ACTIVE: 'tools:rss-discover-active',
  RSS_REFRESH: 'tools:rss-refresh',
  RSS_DELETE_FEED: 'tools:rss-delete-feed',
  RSS_MARK_READ: 'tools:rss-mark-read',
  RSS_MORNING_BRIEF: 'tools:rss-morning-brief',

  // #12 Focus Guard & Pomodoro
  FOCUS_GET_STATE: 'tools:focus-get-state',
  FOCUS_START: 'tools:focus-start',
  FOCUS_STOP: 'tools:focus-stop',
  FOCUS_UPDATE_BLOCKLIST: 'tools:focus-update-blocklist',
  FOCUS_ALLOW_TEMP: 'tools:focus-allow-temp',
  FOCUS_STATE_UPDATED: 'tools:focus-state-updated',

  // #13 X-Ray API Lab (Replay / cURL / Local Mock)
  API_LAB_REPLAY: 'tools:api-lab-replay',
  API_LAB_MOCK_LIST: 'tools:api-lab-mock-list',
  API_LAB_MOCK_UPSERT: 'tools:api-lab-mock-upsert',
  API_LAB_MOCK_DELETE: 'tools:api-lab-mock-delete',
  API_LAB_MOCK_TOGGLE: 'tools:api-lab-mock-toggle',

  // #14 Multi-Device Responsive Emulation Lab
  DEVICE_EMULATE_APPLY: 'tools:device-emulate-apply',
  DEVICE_EMULATE_RESET: 'tools:device-emulate-reset',

  // #15 End-to-End Encrypted Cloud Sync & GitHub Account Multi-Device Handoff
  SYNC_GET_CONFIG: 'tools:sync-get-config',
  SYNC_SAVE_CONFIG: 'tools:sync-save-config',
  SYNC_RUN_NOW: 'tools:sync-run-now',
  SYNC_STATUS_UPDATED: 'tools:sync-status-updated',
  SYNC_GITHUB_AUTH_START: 'tools:sync-github-auth-start',
  SYNC_GITHUB_AUTH_CANCEL: 'tools:sync-github-auth-cancel',
  SYNC_GITHUB_AUTH_STATUS: 'tools:sync-github-auth-status',
  SYNC_GITHUB_AUTH_CHECK: 'tools:sync-github-auth-check',
  SYNC_GITHUB_LOGIN_TOKEN: 'tools:sync-github-login-token',
  SYNC_GITHUB_LOGOUT: 'tools:sync-github-logout',
  SYNC_LIST_DEVICES: 'tools:sync-list-devices',
  SYNC_SEND_TABS: 'tools:sync-send-tabs',
  SYNC_PULL_DEVICE_TABS: 'tools:sync-pull-device-tabs',
  SYNC_CHECK_HANDOFF_NOW: 'tools:sync-check-handoff-now',

  // #16 Raycast Super Command Palette (FX rates + Power Hub trigger)
  FX_RATES_GET: 'tools:fx-rates-get',
  CHROME_OPEN_POWER_HUB: 'chrome:open-power-hub',
  CHROME_OPEN_SCREENSHOT: 'chrome:open-screenshot',
  CHROME_TOGGLE_DROP_SHELF: 'chrome:toggle-drop-shelf',
  CHROME_TOGGLE_READ_ALOUD: 'chrome:toggle-read-aloud',
  LAYOUT_SET_CHROME_MODAL: 'layout:set-chrome-modal',
  LAYOUT_SET_DROP_SHELF: 'layout:set-drop-shelf',

  // In-App Auto-Updater (GitHub Releases)
  UPDATE_GET_STATE: 'update:get-state',
  UPDATE_CHECK: 'update:check',
  UPDATE_DOWNLOAD: 'update:download',
  UPDATE_CANCEL_DOWNLOAD: 'update:cancel-download',
  UPDATE_INSTALL: 'update:install',
  UPDATE_STATE_UPDATED: 'update:state-updated',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_SAVE: 'settings:save',
  SETTINGS_UPDATED: 'settings:updated',
  SETTINGS_TEST_PROVIDER: 'settings:test-provider'
} as const
