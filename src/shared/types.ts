import { ANIME_SCENES } from './anime'
import { DEFAULT_GLASS, type GlassSettings } from './glass'

export type SearchEngineId = 'bing' | 'google' | 'baidu'

export const THEMES = [
  'alabaster', 'graphite', 'mist', 'sage', 'moonlight', 'aurora', 'dawn', 'neon',
  ...ANIME_SCENES.map(scene => scene.id)
] as const
export type ThemeId = typeof THEMES[number]

export type LayoutMode = 'top' | 'vertical'

export type DevToolsDockMode = 'right' | 'bottom'

export type DevToolsPanelTab = 'elements' | 'console' | 'network' | 'storage'

export type OverviewMode = 'closed' | 'spaces' | 'tabs'

export type TriBrainModelId =
  | 'auto'
  | 'deepseek-chat'
  | 'deepseek-reasoner'
  | 'openai-chat'
  | 'openai-fast'

export type EmbeddingProviderId = 'onnx' | 'ollama'

export type BackdropQualityMode = 'adaptive' | 'smooth' | 'static'
export type GraphicsRenderMode = 'auto' | 'gpu' | 'software'
export type EffectiveGraphicsTier = 'gpu' | 'software'

export type ProxyMode = 'system' | 'direct' | 'fixed' | 'pac'

export type HeaderMode = 'single' | 'dual' | 'vertical'
export type SurfaceStyle = GlassSettings['surfaceStyle']
export type CornerStyle = 'pill' | 'soft'
export type OmniboxStyle = 'elastic' | 'always-wide'
export type TabGroupVisualStyle = 'minimal-rail' | 'enamel-badge' | 'soft-pill'
export type TabDensity = 'compact' | 'balanced' | 'spacious'
export type ToolbarItemVisibility = 'pinned' | 'auto' | 'menu'
export type OmniboxControlId = 'adblock' | 'passwords' | 'bookmark' | 'zoom'
export type ToolbarItemId =
  | 'ai'
  | 'devtools'
  | 'bookmarks'
  | 'downloads'
  | 'memory'
  | 'xray'
  | 'reader'
  | 'translate'
  | 'split'
  | 'extensions'
  | 'theme'
  | 'vertical-toggle'

export interface ToolbarItemConfig {
  id: ToolbarItemId
  mode: ToolbarItemVisibility
}

export interface UiPresetConfig extends GlassSettings {
  headerMode: HeaderMode
  cornerStyle: CornerStyle
  omniboxStyle: OmniboxStyle
  groupStyle: TabGroupVisualStyle
  tabDensity: TabDensity
  showBookmarksBar: boolean
  showBrandMark: boolean
  showSpacesButton: boolean
  showReloadButton: boolean
  showTabCountBadge: boolean
  omniboxControls: OmniboxControlId[]
  toolbarItems: ToolbarItemConfig[]
}

export interface CustomUiPreset {
  id: string
  name: string
  createdAt: number
  config: UiPresetConfig
}

export interface UiCustomizationSettings extends Omit<UiPresetConfig, 'showBookmarksBar'> {
  tintPages?: boolean
  glassGlow?: boolean
  timeLight?: boolean
  continueBrowsing?: boolean
  weather?: boolean
  agenda?: boolean
  tasks?: boolean
  customPresets: CustomUiPreset[]
}

export const DEFAULT_TOOLBAR_ITEMS: ToolbarItemConfig[] = [
  { id: 'ai', mode: 'pinned' },
  { id: 'devtools', mode: 'pinned' },
  { id: 'xray', mode: 'auto' },
  { id: 'reader', mode: 'auto' },
  { id: 'translate', mode: 'auto' },
  { id: 'split', mode: 'auto' },
  { id: 'downloads', mode: 'auto' },
  { id: 'extensions', mode: 'auto' },
  { id: 'bookmarks', mode: 'menu' },
  { id: 'memory', mode: 'menu' },
  { id: 'theme', mode: 'menu' },
  { id: 'vertical-toggle', mode: 'menu' }
]

export const DEFAULT_UI_CUSTOMIZATION: UiCustomizationSettings = {
  headerMode: 'single',
  ...DEFAULT_GLASS,
  cornerStyle: 'pill',
  omniboxStyle: 'elastic',
  groupStyle: 'minimal-rail',
  tabDensity: 'balanced',
  showBrandMark: true,
  showSpacesButton: true,
  showReloadButton: true,
  showTabCountBadge: true,
  omniboxControls: ['adblock', 'passwords', 'bookmark', 'zoom'],
  toolbarItems: DEFAULT_TOOLBAR_ITEMS,
  customPresets: []
}

export const BUILTIN_UI_PRESETS: Array<{
  id: string
  name: string
  subtitle: string
  config: UiPresetConfig
}> = [
  {
    id: 'preset-single-elastic',
    name: '方案 A · 单行弹性流光',
    subtitle: '56px 单行浮岛 · 域名胶囊点开搜 · 视野最大',
    config: {
      headerMode: 'single',
      ...DEFAULT_GLASS,
      cornerStyle: 'pill',
      omniboxStyle: 'elastic',
      groupStyle: 'minimal-rail',
      tabDensity: 'balanced',
      showBookmarksBar: false,
      showBrandMark: true,
      showSpacesButton: true,
      showReloadButton: true,
      showTabCountBadge: true,
      omniboxControls: ['adblock', 'passwords', 'bookmark', 'zoom'],
      toolbarItems: DEFAULT_TOOLBAR_ITEMS
    }
  },
  {
    id: 'preset-vertical-rail',
    name: '方案 B · 垂直玻璃多标签',
    subtitle: '左侧树形分组长标题 · 顶部单行极空灵',
    config: {
      headerMode: 'vertical',
      ...DEFAULT_GLASS,
      cornerStyle: 'pill',
      omniboxStyle: 'always-wide',
      groupStyle: 'minimal-rail',
      tabDensity: 'balanced',
      showBookmarksBar: false,
      showBrandMark: true,
      showSpacesButton: true,
      showReloadButton: true,
      showTabCountBadge: true,
      omniboxControls: ['adblock', 'passwords', 'bookmark', 'zoom'],
      toolbarItems: [
        { id: 'ai', mode: 'pinned' },
        { id: 'devtools', mode: 'pinned' },
        { id: 'xray', mode: 'auto' },
        { id: 'reader', mode: 'auto' },
        { id: 'translate', mode: 'auto' },
        { id: 'split', mode: 'auto' },
        { id: 'downloads', mode: 'auto' },
        { id: 'extensions', mode: 'auto' },
        { id: 'bookmarks', mode: 'menu' },
        { id: 'memory', mode: 'menu' },
        { id: 'theme', mode: 'pinned' },
        { id: 'vertical-toggle', mode: 'menu' }
      ]
    }
  },
  {
    id: 'preset-dual-unified',
    name: '方案 C · 双行整玻璃融合',
    subtitle: '顶部全宽整条标签带 + 常驻宽大地址栏',
    config: {
      headerMode: 'dual',
      ...DEFAULT_GLASS,
      cornerStyle: 'pill',
      omniboxStyle: 'always-wide',
      groupStyle: 'minimal-rail',
      tabDensity: 'balanced',
      showBookmarksBar: false,
      showBrandMark: true,
      showSpacesButton: true,
      showReloadButton: true,
      showTabCountBadge: true,
      omniboxControls: ['adblock', 'passwords', 'bookmark', 'zoom'],
      toolbarItems: [
        { id: 'ai', mode: 'pinned' },
        { id: 'bookmarks', mode: 'pinned' },
        { id: 'downloads', mode: 'pinned' },
        { id: 'memory', mode: 'pinned' },
        { id: 'devtools', mode: 'pinned' },
        { id: 'theme', mode: 'pinned' },
        { id: 'xray', mode: 'auto' },
        { id: 'reader', mode: 'auto' },
        { id: 'translate', mode: 'auto' },
        { id: 'split', mode: 'auto' },
        { id: 'extensions', mode: 'auto' },
        { id: 'vertical-toggle', mode: 'menu' }
      ]
    }
  }
]

export interface ProxySettings {
  mode: ProxyMode
  scheme: 'http' | 'https' | 'socks5'
  host: string
  port: number
  bypassRules: string
  pacUrl: string
}

export interface UpdateSettings {
  autoCheck: boolean
  githubRepo: string
  includePrerelease: boolean
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error'

export interface AppUpdateState {
  taskId?: number
  platform?: string
  arch?: string
  includePrerelease?: boolean
  status: AppUpdateStatus
  currentVersion: string
  latestVersion?: string
  releaseName?: string
  releaseNotes?: string
  releaseUrl?: string
  publishedAt?: string
  assetName?: string
  assetUrl?: string
  assetSizeBytes?: number
  downloadedBytes?: number
  progressPercent?: number
  speedBytesPerSec?: number
  downloadedFilePath?: string
  checkedAt?: number
  error?: string
  repo: string
}

export interface McpSettings {
  enabled: boolean
  port: number
  token: string
  allowPersonalTabs: boolean
  exposeXRayAndConsole: boolean
  notifyOnAttention: boolean
  sensitiveActionGuard?: boolean
  exposeMemoryAndBookmarks?: boolean
  fastBackgroundMode?: boolean
  sensitiveDomains?: string[]
}

export interface McpActivityItem {
  id: string
  tool: string
  summary: string
  status: 'ok' | 'error' | 'attention'
  durationMs: number
  timestamp: number
  spaceId?: string
  tabId?: string
}

export type AgentControlMode = 'inactive' | 'agent-controlling' | 'user-controlling'

export interface AgentCursorAction {
  x?: number
  y?: number
  label?: string
  kind?: 'move' | 'click' | 'fill' | 'scroll' | 'browse'
  seq?: number
}

export interface AgentControlState {
  spaceId: string
  mode: AgentControlMode
  source: 'mcp' | 'autopilot'
  taskTitle: string
  statusText: string
  handoffReason?: string
  topBannerText?: string
  cursor?: {
    x?: number
    y?: number
    label?: string
    kind?: 'move' | 'click' | 'fill' | 'scroll' | 'browse'
    seq: number
  }
  updatedAt: number
}

export interface McpDiagnostics {
  ok: boolean
  checkedAt: number
  checks: Array<{ label: string; ok: boolean; error?: string }>
}

export interface McpServerStatus {
  definedToolCount: number
  availableToolCount: number
  clientState: 'recent' | 'connected' | 'idle'
  lastError?: string
  lastDiagnostics?: McpDiagnostics
  running: boolean
  enabled: boolean
  host: string
  port: number
  endpointUrl: string
  token: string
  activeAiSpaces: number
  totalCalls: number
  lastCallAt: number | null
  error?: string
  stdioBridgePath: string
  cliPath: string
  skillSourcePath: string
  skillInstalledPath: string
  skillInstalled: boolean
  recentActivity: McpActivityItem[]
}

export interface LucentSettings {
  theme: ThemeId
  layout: LayoutMode
  searchEngine: SearchEngineId
  browser: {
    homepage: string
    defaultZoom: number
    askBeforeDownload: boolean
    recordHistory: boolean
    restoreSession: boolean
    adBlockEnabled: boolean
    adBlockAllowlist: string[]
    mouseGesturesEnabled: boolean
    semanticMemoryEnabled: boolean
    passwordAutofillEnabled: boolean
    showBookmarksBar: boolean
    spellcheckEnabled: boolean
    spellcheckLanguages: string[]
  }
  proxy: ProxySettings
  mcp: McpSettings
  updates: UpdateSettings
  readingSites?: string[]
  ui: UiCustomizationSettings
  performance: {
    memorySaverEnabled: boolean
    idleHibernateMinutes: number
    maxActiveTabs: number
    backdropMode: BackdropQualityMode
    graphicsMode: GraphicsRenderMode
  }
  deepseek: {
    apiKey: string
    baseUrl: string
    chatModel: string
    reasonerModel: string
  }
  openai: {
    apiKey: string
    baseUrl: string
    chatModel: string
    fastModel: string
  }
  embedding: {
    provider: EmbeddingProviderId
    onnxModel: string
    ollamaBaseUrl: string
    ollamaModel: string
  }
  defaultModel: TriBrainModelId
}

export const DEFAULT_SETTINGS: LucentSettings = {
  theme: 'alabaster',
  layout: 'top',
  searchEngine: 'bing',
  browser: {
    homepage: 'lucent://newtab',
    defaultZoom: 1,
    askBeforeDownload: false,
    recordHistory: true,
    restoreSession: true,
    adBlockEnabled: true,
    adBlockAllowlist: [],
    mouseGesturesEnabled: true,
    semanticMemoryEnabled: true,
    passwordAutofillEnabled: true,
    showBookmarksBar: false,
    spellcheckEnabled: true,
    spellcheckLanguages: ['en-US']
  },
  proxy: {
    mode: 'system',
    scheme: 'http',
    host: '127.0.0.1',
    port: 7890,
    bypassRules: 'localhost,127.0.0.1,<local>',
    pacUrl: ''
  },
  mcp: {
    enabled: true,
    port: 19388,
    token: '',
    allowPersonalTabs: true,
    exposeXRayAndConsole: true,
    notifyOnAttention: true,
    sensitiveActionGuard: true,
    exposeMemoryAndBookmarks: true,
    fastBackgroundMode: true,
    sensitiveDomains: []
  },
  updates: {
    autoCheck: true,
    githubRepo: 'wenhpoe/lucent-browser',
    includePrerelease: false
  },
  ui: DEFAULT_UI_CUSTOMIZATION,
  performance: {
    memorySaverEnabled: true,
    idleHibernateMinutes: 10,
    maxActiveTabs: 6,
    backdropMode: 'adaptive',
    graphicsMode: 'auto'
  },
  deepseek: {
    apiKey: '',
    baseUrl: 'https://api.deepseek.com',
    chatModel: 'deepseek-chat',
    reasonerModel: 'deepseek-reasoner'
  },
  openai: {
    apiKey: '',
    baseUrl: 'https://api.openai.com/v1',
    chatModel: 'gpt-4o',
    fastModel: 'gpt-4o-mini'
  },
  embedding: {
    provider: 'onnx',
    onnxModel: 'Xenova/bge-small-zh-v1.5',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: 'bge-m3'
  },
  defaultModel: 'auto'
}

export interface TabMemoryInfo {
  tabId: string
  title: string
  url: string
  favicon?: string
  memoryMB: number
  isActive: boolean
  isHibernated: boolean
  isPinned: boolean
  isAudible: boolean
  isInternal: boolean
}

export interface MemoryMetricsSnapshot {
  totalMB: number
  mainMB: number
  gpuMB: number
  rendererMB: number
  cpuPercent: number
  liveWebTabs: number
  hibernatedTabs: number
  tabs: TabMemoryInfo[]
}

export type TabGroupColorId =
  | 'blue'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'amber'
  | 'emerald'
  | 'cyan'
  | 'slate'

export interface TabGroupInfo {
  id: string
  name: string
  color: TabGroupColorId
  collapsed: boolean
}

export interface SpaceInfo {
  id: string
  name: string
  displayTitle: string
  isolated: boolean
  isAiTask?: boolean
  activeTabId: string | null
  activeTabUrl: string
  activeTabTitle: string
  activeTabFavicon?: string
  isActiveTabInternal: boolean
  tabCount: number
  hibernatedCount: number
  lastActiveAt: number
  needsAttention: boolean
  attentionLabel?: string
  hasThumbnail: boolean
  thumbnailRev: number
  proxyConfig?: SpaceProxyConfig
}

export type PageLoadStage = 'request' | 'committed' | 'interactive' | 'complete' | 'failed' | 'stopped'

export interface TabInfo {
  id: string
  spaceId: string
  url: string
  title: string
  favicon?: string
  groupId?: string
  isLoading: boolean
  loadStage?: PageLoadStage
  pageCover?: 'initial' | 'restore' | 'stopped' | 'network'
  networkError?: string
  siteColor?: string
  canGoBack: boolean
  canGoForward: boolean
  isInternal: boolean
  isHibernated: boolean
  isPinned: boolean
  isMuted: boolean
  isAudible: boolean
  zoomFactor: number
  xRayEnabled: boolean
  xRayCount: number
  blockedCount?: number
  readerActive?: boolean
  translateActive?: boolean
  savedPasswordCount?: number
  hasPendingPasswordSave?: boolean
  lastActiveAt?: number
  containerId?: string
  containerName?: string
  containerColor?: string
  cookiesDismissed?: number
  volumePercent?: number
}

export interface AiTask {
  files?: import('./ai-files').TaskFile[]
  id: string
  source: 'mcp' | 'autopilot' | 'research' | 'workflow'
  title: string
  spaceId: string
  tabId: string
  url: string
  state: 'running' | 'waiting' | 'completed' | 'failed' | 'stopped' | 'interrupted'
  steps: Array<{ label: string; state: AiTask['state']; at: number }>
  evidence: string[]
  evidenceCount?: number
  updatedAt: number
}

export interface BrowserStateSnapshot {
  aiTasks?: AiTask[]
  tabs: TabInfo[]
  tabGroups: TabGroupInfo[]
  allTabs: TabInfo[]
  allTabGroups: TabGroupInfo[]
  spaces: SpaceInfo[]
  activeSpaceId: string
  overviewMode: OverviewMode
  spacesOverviewOpen: boolean
  activeTabId: string | null
  splitTabId: string | null
  splitRatio: number
  peekUrl: string | null
  peekTitle: string
  peekLoading: boolean
  adBlockTotalBlocked: number
  vaultLocked: boolean
  vaultHasMasterPassword: boolean
  isIncognito: boolean
  showBookmarksBar: boolean
  extensionsCount: number
  layoutMode: LayoutMode
  leftRailCollapsed: boolean
  sidebarOpen: boolean
  sidebarWidth: number
  devtoolsOpen: boolean
  devtoolsDock: DevToolsDockMode
  devtoolsWidth: number
  devtoolsHeight: number
  devtoolsTab: DevToolsPanelTab
  isMaximized: boolean
  canReopenClosedTab: boolean
  activeDownloadsCount: number
  activeSpaceAgentControl?: AgentControlState | null
  tileLayout?: TileLayoutState
  containers?: AccountContainer[]
  focusGuard?: FocusGuardState
  graphicsTier?: EffectiveGraphicsTier
  systemGlassActive?: boolean
  readingHost?: string
  headerCollapsed?: boolean
  studioOpen?: boolean
  windowMinimized?: boolean
  graphicsReason?: string
}

export interface SessionTemplateSummary {
  id: string
  name: string
  createdAt: number
  spaceCount: number
  tabCount: number
}

export interface SemanticMemoryItem {
  id: string
  url: string
  title: string
  snippet: string
  visitedAt: number
  score?: number
}

export interface ClipNoteItem {
  id: string
  title: string
  content: string
  sourceUrl?: string
  sourceTitle?: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface AutopilotStepEvent {
  runId: string
  status: 'running' | 'needs-human' | 'done' | 'error' | 'stopped'
  step: number
  action: string
  detail: string
  thought?: string
  timestamp: number
}

export type MouseGestureAction =
  | 'back'
  | 'forward'
  | 'new-tab'
  | 'close-tab'
  | 'reload'
  | 'scroll-top'

export interface HistoryItem {
  id: string
  url: string
  title: string
  favicon?: string
  visitedAt: number
  visitCount: number
}

export interface BookmarkItem {
  updatedAt?: number
  id: string
  url: string
  title: string
  favicon?: string
  folder: string
  createdAt: number
}

export interface DownloadItemInfo {
  taskId?: string
  operationId?: string
  missing?: boolean
  id: string
  filename: string
  url: string
  savePath: string
  totalBytes: number
  receivedBytes: number
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
  isPaused: boolean
  startedAt: number
}

export interface FindInPageState {
  query: string
  activeMatchOrdinal: number
  matches: number
}

export interface XRayCaptureItem {
  id: string
  tabId: string
  url: string
  method: string
  status: number
  contentType: string
  size: number
  timestamp: number
  preview: string
  bodyText: string
}

// ==================== Built-in Liquid Glass Context Menu & Popovers ====================
export type ContextMenuIconId =
  | 'plus'
  | 'reload'
  | 'copy'
  | 'pin'
  | 'mute'
  | 'unmute'
  | 'link'
  | 'radar'
  | 'code'
  | 'close'
  | 'close-others'
  | 'close-right'
  | 'reopen'
  | 'external'
  | 'image'
  | 'download'
  | 'sparkles'
  | 'search'
  | 'undo'
  | 'redo'
  | 'scissors'
  | 'clipboard'
  | 'select-all'
  | 'back'
  | 'forward'
  | 'printer'
  | 'inspect'
  | 'star'
  | 'moon'
  | 'zap'
  | 'folder-plus'
  | 'folder'
  | 'ungroup'

export interface ContextMenuItem {
  id: string
  type?: 'item' | 'separator'
  label?: string
  shortcut?: string
  icon?: ContextMenuIconId
  disabled?: boolean
  danger?: boolean
  accent?: boolean
  checked?: boolean
}

export type OverlayPopoverAction =
  | { type: 'bookmark-open'; url: string; newTab?: boolean }
  | { type: 'bookmark-toggle-current' }
  | { type: 'bookmark-save'; id?: string; url: string; title: string; folder: string }
  | { type: 'bookmark-remove'; id: string }
  | { type: 'bookmark-open-page' }
  | { type: 'download-pause-toggle'; id: string }
  | { type: 'download-cancel'; id: string }
  | { type: 'download-open-file'; savePath: string }
  | { type: 'download-show-folder'; savePath: string }
  | { type: 'download-clear-finished' }
  | { type: 'download-open-dir' }
  | { type: 'download-open-page' }
  | { type: 'history-open'; url: string; newTab?: boolean }
  | { type: 'history-remove'; id: string }
  | { type: 'history-open-page' }
  | { type: 'zoom'; direction: 'in' | 'out' | 'reset' }
  | { type: 'print' }
  | { type: 'fullscreen' }
  | { type: 'open-devtools'; dock?: DevToolsDockMode }
  | { type: 'open-native-devtools' }
  | { type: 'open-studio' }
  | { type: 'open-command' }
  | { type: 'open-memory' }
  | { type: 'ui-patch'; patch: Partial<UiCustomizationSettings> }
  | { type: 'ui-level'; field: 'glassOpacity' | 'glassBlur'; value: number }
  | { type: 'ui-set-bookmarks-bar'; show: boolean }
  | { type: 'ui-apply-preset'; presetId: string }
  | { type: 'ui-save-preset'; name: string }
  | { type: 'ui-delete-preset'; presetId: string }
  | { type: 'ui-reset' }
  | { type: 'toggle-reader' }
  | { type: 'toggle-immersive'; host: string }
  | { type: 'copy-current-url' }
  | { type: 'toggle-translate' }
  | { type: 'toggle-split' }
  | { type: 'quit-app' }
  | { type: 'memory-hibernate-tab'; tabId: string }
  | { type: 'memory-wake-tab'; tabId: string }
  | { type: 'memory-boost-all' }
  | { type: 'memory-refresh' }
  | { type: 'memory-open-settings' }
  | { type: 'tabs-switch'; tabId: string }
  | { type: 'tabs-close'; tabId: string }
  | { type: 'tabs-hibernate'; tabId: string }
  | { type: 'tabs-auto-group' }
  | { type: 'tabs-deduplicate' }
  | { type: 'tabs-new-group' }
  | { type: 'group-update'; groupId: string; name?: string; color?: TabGroupColorId }
  | { type: 'group-toggle-collapse'; groupId: string }
  | { type: 'group-new-tab'; groupId: string }
  | { type: 'group-hibernate'; groupId: string }
  | { type: 'group-ungroup'; groupId: string }
  | { type: 'group-close'; groupId: string }
  | { type: 'passwords-open-page' }
  | { type: 'password-fill'; id: string; includeTotp?: boolean }
  | { type: 'password-copy-username'; id: string }
  | { type: 'password-copy-password'; id: string }
  | { type: 'password-copy-totp'; id: string }
  | { type: 'password-fill-generated'; length?: number }
  | { type: 'password-save-pending'; promptId: string; username: string; spaceOnly: boolean }
  | { type: 'password-never-save'; promptId: string }
  | { type: 'password-dismiss-pending'; promptId: string }
  | { type: 'password-unlock'; masterPassword: string }
  | { type: 'password-lock' }
  | { type: 'password-open-unlock' }
  | { type: 'omnibox-select'; item: OmniboxSuggestion }
  | { type: 'site-permission-set'; origin: string; permission: SitePermissionType; decision: SitePermissionDecision }
  | { type: 'site-clear-data'; origin: string }
  | { type: 'permission-respond'; requestId: string; decision: 'allow' | 'block' | 'allow-once' }
  | { type: 'media-toggle-play'; tabId: string }
  | { type: 'media-toggle-mute'; tabId: string }
  | { type: 'media-toggle-pip'; tabId: string }
  | { type: 'media-focus-tab'; tabId: string }
  | { type: 'window-new'; incognito?: boolean }
  | { type: 'bookmarks-bar-toggle' }
  | { type: 'page-save-as' }
  | { type: 'page-export-pdf' }
  | { type: 'page-view-source' }
  | { type: 'extensions-open-page' }
  | { type: 'extension-open-popup'; extensionId: string }

// ==================== Chrome Native Features: Omnibox, Permissions, Autofill, Extensions, Media ====================
export type OmniboxSuggestionKind = 'calculation' | 'ask' | 'url' | 'search' | 'history' | 'bookmark' | 'tab' | 'internal'

export interface OmniboxSuggestion {
  id: string
  kind: OmniboxSuggestionKind
  title: string
  subtitle?: string
  url: string
  tabId?: string
  favicon?: string
}

export type SitePermissionType =
  | 'camera'
  | 'microphone'
  | 'notifications'
  | 'geolocation'
  | 'clipboard'
  | 'popups'

export type SitePermissionDecision = 'allow' | 'block' | 'ask'

export interface SiteInfoSnapshot {
  origin: string
  host: string
  protocol: string
  isSecure: boolean
  isInternal: boolean
  cookieCount: number
  permissions: Record<SitePermissionType, SitePermissionDecision>
}

export interface PendingPermissionRequest {
  requestId: string
  origin: string
  host: string
  permission: SitePermissionType
  label: string
}

export interface MediaTabItem {
  tabId: string
  title: string
  url: string
  favicon?: string
  isAudible: boolean
  isMuted: boolean
  isActive: boolean
}

export interface AutofillProfileItem {
  id: string
  label: string
  fullName: string
  email: string
  phone: string
  company?: string
  address?: string
  city?: string
  postalCode?: string
  taxId?: string
  updatedAt: number
}

export interface ChromeExtensionInfo {
  loadError?: string
  id: string
  name: string
  version: string
  description: string
  path: string
  enabled: boolean
  iconDataUrl?: string
  popupPath?: string
  installedAt: number
}

export interface DefaultBrowserStatus {
  isDefaultHttp: boolean
  isDefaultHttps: boolean
  platform: string
}

// ==================== Local Encrypted Password Vault & 2FA TOTP ====================
export type PasswordStrength = 'weak' | 'medium' | 'strong'

export interface PasswordEntrySummary {
  id: string
  origin: string
  host: string
  title: string
  username: string
  hasTotp: boolean
  notes?: string
  spaceId?: string
  strength: PasswordStrength
  reusedCount: number
  createdAt: number
  updatedAt: number
  lastUsedAt?: number
  useCount: number
}

export interface PasswordTotpCode {
  code: string
  remainingSeconds: number
  period: number
}

export interface PasswordVaultStatus {
  hasMasterPassword: boolean
  isLocked: boolean
  autoLockMinutes: number
  encryptionBackend: 'custom-password-aes256' | 'dpapi' | 'aes-fallback'
  totalCount: number
  weakCount: number
  reusedCount: number
  totpCount: number
  neverSaveHosts: string[]
}

export interface PendingPasswordSave {
  promptId: string
  tabId: string
  spaceId: string
  origin: string
  host: string
  title: string
  username: string
  isUpdate: boolean
  existingId?: string
  createdAt: number
}

export interface PasswordUpsertInput {
  id?: string
  origin: string
  title?: string
  username: string
  password: string
  totpSecret?: string
  notes?: string
  spaceId?: string
}

export interface PasswordGenerateOptions {
  length?: number
  uppercase?: boolean
  lowercase?: boolean
  numbers?: boolean
  symbols?: boolean
}

export interface PasswordImportResult {
  imported: number
  updated: number
  skipped: number
}

// ==================== Built-in Liquid Glass DevTools (CDP) ====================
export interface DevToolsConsoleEntry {
  id: string
  level: 'log' | 'info' | 'warn' | 'error' | 'debug' | 'result' | 'input'
  text: string
  details?: string
  source?: string
  timestamp: number
}

export interface DevToolsNetworkTiming {
  dnsMs: number
  connectMs: number
  sslMs: number
  waitMs: number
  downloadMs: number
}

export interface DevToolsSecurityDetails {
  protocol: string
  cipher: string
  subjectName: string
  issuer: string
  validTo: number
}

export interface DevToolsNetworkEntry {
  requestId: string
  url: string
  method: string
  status: number
  statusText: string
  protocol?: string
  resourceType: string
  mimeType: string
  size: number
  decodedSize?: number
  durationMs: number
  startTime: number
  finished: boolean
  failed?: boolean
  errorText?: string
  remoteAddress?: string
  fromCache?: boolean
  fromServiceWorker?: boolean
  source?: 'cdp' | 'webRequest'
  redirectChain?: Array<{ url: string; status: number }>
  requestHeaders?: Record<string, string>
  responseHeaders?: Record<string, string>
  postData?: string
  hasPostData?: boolean
  timing?: DevToolsNetworkTiming
  securityDetails?: DevToolsSecurityDetails
}

export interface DevToolsDomNode {
  nodeId: number
  backendNodeId?: number
  nodeType: number
  nodeName: string
  localName: string
  nodeValue?: string
  attributes: Array<{ name: string; value: string }>
  childNodeCount: number
  children?: DevToolsDomNode[]
}

export interface DevToolsCssRule {
  selector: string
  origin: 'inline' | 'regular' | 'user-agent'
  source?: string
  properties: Array<{ name: string; value: string; disabled?: boolean }>
}

export interface DevToolsBoxModel {
  width: number
  height: number
  margin: [number, number, number, number]
  border: [number, number, number, number]
  padding: [number, number, number, number]
}

export interface DevToolsNodeDetails {
  nodeId: number
  tagName: string
  selector: string
  inlineStyle: string
  attributes: Array<{ name: string; value: string }>
  matchedRules: DevToolsCssRule[]
  computedStyles: Array<{ name: string; value: string }>
  boxModel: DevToolsBoxModel | null
  outerHTML: string
}

export interface DevToolsStorageSnapshot {
  origin: string
  cookies: Array<{
    name: string
    value: string
    domain: string
    path: string
    httpOnly: boolean
    secure: boolean
    expires: number
  }>
  localStorage: Array<{ key: string; value: string }>
  sessionStorage: Array<{ key: string; value: string }>
}

export type DevToolsEventPayload =
  | { tabId: string; type: 'console-added'; entry: DevToolsConsoleEntry }
  | { tabId: string; type: 'console-cleared' }
  | {
      tabId: string
      type: 'network-updated'
      entry: DevToolsNetworkEntry
      replacedRequestId?: string
    }
  | { tabId: string; type: 'network-cleared' }
  | {
      tabId: string
      type: 'dom-inspected'
      nodeId: number
      pathNodeIds: number[]
      root?: DevToolsDomNode | null
    }
  | { tabId: string; type: 'picker-state'; active: boolean }
  | { tabId: string; type: 'dom-invalidated' }

export interface ExtractedPageContent {
  tabId: string
  url: string
  title: string
  byline?: string
  markdown: string
  method: 'readability' | 'dom-walker' | 'internal'
  truncated: boolean
}

export interface SelectionPayload {
  tabId: string
  text: string
  contextBefore: string
  contextAfter: string
  rect: {
    x: number
    y: number
    width: number
    height: number
  }
}

export type SelectionActionType = 'explain' | 'translate' | 'summarize' | 'ask' | 'clip'

export interface SelectionActionEvent {
  action: SelectionActionType
  payload: SelectionPayload
}

export type CommandPaletteAction =
  | { type: 'switch-tab'; tabId: string }
  | { type: 'new-tab'; url?: string }
  | { type: 'navigate-or-search'; input: string }
  | { type: 'ai-ask'; prompt: string }
  | { type: 'toggle-xray' }
  | { type: 'toggle-sidebar' }
  | { type: 'toggle-layout' }
  | { type: 'toggle-rail' }
  | { type: 'set-theme'; theme: ThemeId }
  | { type: 'open-settings' }
  | { type: 'open-history' }
  | { type: 'open-bookmarks' }
  | { type: 'open-downloads' }
  | { type: 'open-passwords' }
  | { type: 'open-extensions' }
  | { type: 'new-window'; incognito?: boolean }
  | { type: 'toggle-bookmarks-bar' }
  | { type: 'save-page' }
  | { type: 'export-pdf' }
  | { type: 'view-source' }
  | { type: 'toggle-pip' }
  | { type: 'open-find' }
  | { type: 'open-devtools' }
  | { type: 'open-tabs-finder' }
  | { type: 'open-spaces-overview' }
  | { type: 'auto-group-tabs' }
  | { type: 'reopen-closed-tab' }
  | { type: 'toggle-bookmark' }
  | { type: 'vision-analyze' }
  | { type: 'copy-text'; text: string; toast?: string }
  | { type: 'open-power-hub'; section?: PowerHubSection }
  | { type: 'screenshot'; mode: 'viewport' | 'fullpage' }
  | { type: 'toggle-drop-shelf' }
  | { type: 'toggle-read-aloud' }
  | { type: 'open-mini-window' }
  | { type: 'archive-current-page' }
  | { type: 'toggle-focus-mode' }

export interface ChatContextTabRef {
  id: string
  title: string
  url: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoning?: string
  modelUsed?: string
  providerUsed?: 'deepseek' | 'openai'
  contextTabs?: ChatContextTabRef[]
  hasScreenshot?: boolean
  hasXRay?: boolean
  timestamp: number
  isStreaming?: boolean
  error?: string
}

export interface ChatRequestPayload {
  requestId: string
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
  }>
  modelPreference: TriBrainModelId
  contextTabIds: string[]
  includeScreenshot?: boolean
  includeXRay?: boolean
  selectionContext?: {
    text: string
    contextBefore: string
    contextAfter: string
  }
}

export interface ChatStreamEvent {
  requestId: string
  type: 'meta' | 'reasoning' | 'delta' | 'done' | 'error'
  content?: string
  modelUsed?: string
  providerUsed?: 'deepseek' | 'openai'
  contextTabs?: ChatContextTabRef[]
  error?: string
}

export interface TabPreviewAnchor {
  id: string
  x: number
  y: number
}

export type OverlayPayload =
  | { mode: 'tab-preview'; theme: ThemeId; title: string; host: string; image?: string; status: string }
  | { mode: 'utility'; theme: ThemeId; message?: string; undoId?: number; split?: boolean; tiled?: boolean }
  | { mode: 'hidden' }
  | { mode: 'selection'; payload: SelectionPayload; theme: ThemeId }
  | { mode: 'command'; tabs: TabInfo[]; tabGroups: TabGroupInfo[]; activeTabId: string | null; theme: ThemeId }
  | {
      mode: 'studio'
      theme: ThemeId
      layout: LayoutMode
      sidebarOpen: boolean
      showBookmarksBar: boolean
      ui: UiCustomizationSettings
      headerHeight: number
      anchorX?: number
      viewportWidth: number
      viewportHeight: number
    }
  | { mode: 'find'; theme: ThemeId; state: FindInPageState }
  | {
      mode: 'context-menu'
      theme: ThemeId
      menuId: string
      x: number
      y: number
      viewportWidth: number
      viewportHeight: number
      title?: string
      items: ContextMenuItem[]
    }
  | {
      mode: 'app-menu'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      isWeb: boolean
      readingHost?: string
      readingEnabled?: boolean
      zoomPct: number
      isBookmarked: boolean
      isFullScreen: boolean
      xRayEnabled: boolean
      canReopenClosedTab: boolean
      devtoolsOpen: boolean
      devtoolsDock: DevToolsDockMode
      activeDownloadsCount: number
    }
  | {
      mode: 'bookmarks-popover'
      editing?: boolean
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      bookmarks: BookmarkItem[]
      currentTab: { url: string; title: string; favicon?: string; isWeb: boolean } | null
    }
  | {
      mode: 'downloads-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      downloads: DownloadItemInfo[]
    }
  | {
      mode: 'history-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      history: HistoryItem[]
    }
  | {
      mode: 'memory-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      metrics: MemoryMetricsSnapshot
      memorySaverEnabled: boolean
      maxActiveTabs: number
    }
  | {
      mode: 'tabs-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      tabs: TabInfo[]
      tabGroups: TabGroupInfo[]
      activeTabId: string | null
    }
  | {
      mode: 'group-editor'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      group: TabGroupInfo
      tabCount: number
    }
  | {
      mode: 'passwords-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      anchorAlign?: 'left' | 'right'
      viewportWidth: number
      viewportHeight: number
      host: string
      origin: string
      spaceId: string
      spaceName: string
      isWeb: boolean
      vaultStatus: PasswordVaultStatus
      matches: PasswordEntrySummary[]
      pendingSave: PendingPasswordSave | null
      unlockError?: string
    }
  | {
      mode: 'password-autofill-dropdown'
      theme: ThemeId
      host: string
      origin: string
      fieldType: 'username' | 'password'
      query: string
      selectedIndex: number
      vaultLocked: boolean
      matches: PasswordEntrySummary[]
    }
  | {
      mode: 'password-save-banner'
      theme: ThemeId
      pendingSave: PendingPasswordSave
      spaceName: string
    }
  | {
      mode: 'omnibox-suggest'
      theme: ThemeId
      query: string
      items: OmniboxSuggestion[]
      selectedIndex: number
    }
  | {
      mode: 'site-info-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      site: SiteInfoSnapshot
    }
  | {
      mode: 'permission-prompt'
      theme: ThemeId
      request: PendingPermissionRequest
    }
  | {
      mode: 'media-popover'
      theme: ThemeId
      anchorX: number
      anchorY: number
      viewportWidth: number
      viewportHeight: number
      items: MediaTabItem[]
      activeTabIsWeb: boolean
      activeTabId: string | null
    }

export interface OmniboxCommandResult {
  handledAs: 'navigate' | 'search' | 'ai-ask' | 'internal'
  prompt?: string
}

// ==================== AI Power Suite (v1.1.0) ====================

export interface DeepResearchSource {
  index: number
  title: string
  url: string
  domain: string
  snippet: string
  status: 'reading' | 'done' | 'failed'
}

export interface DeepResearchEvent {
  runId: string
  status: 'planning' | 'searching' | 'reading' | 'synthesizing' | 'done' | 'error' | 'stopped'
  stageText: string
  subQueries?: string[]
  sources?: DeepResearchSource[]
  reportDelta?: string
  reportMarkdown?: string
  error?: string
  timestamp: number
}

export interface ExtractedTableResult {
  title: string
  sourceUrl: string
  pagesScanned: number
  usedXRay: boolean
  columns: string[]
  rows: Array<Record<string, string>>
  summary?: string
}

export interface AiWatchCheckRecord {
  checkedAt: number
  changed: boolean
  triggered: boolean
  summary: string
  excerpt: string
}

export interface AiWatchRule {
  id: string
  updatedAt?: number
  consecutiveFailures?: number
  lastNotificationAt?: number
  lastNotificationKey?: string
  name: string
  url: string
  condition: string
  intervalMinutes: number
  enabled: boolean
  createdAt: number
  lastCheckedAt?: number
  lastChangedAt?: number
  lastStatus?: 'idle' | 'checking' | 'ok' | 'triggered' | 'error'
  lastSummary?: string
  lastError?: string
  lastSnapshotText?: string
  history: AiWatchCheckRecord[]
}

export type WorkflowStepKind = 'navigate' | 'click' | 'fill' | 'press_key' | 'scroll' | 'wait'

export interface WorkflowStep {
  id: string
  kind: WorkflowStepKind
  label: string
  url?: string
  selector?: string
  textHint?: string
  ariaHint?: string
  value?: string
  key?: string
  direction?: 'down' | 'up' | 'top' | 'bottom'
  waitMs?: number
}

export interface WorkflowSkill {
  id: string
  name: string
  description: string
  startUrl: string
  params: string[]
  steps: WorkflowStep[]
  createdAt: number
  updatedAt: number
  runCount: number
  lastRunAt?: number
}

export interface WorkflowRunEvent {
  runId: string
  workflowId: string
  status: 'running' | 'healing' | 'done' | 'error' | 'stopped'
  stepIndex: number
  totalSteps: number
  detail: string
  timestamp: number
}

export interface WorkflowRecordStatus {
  recording: boolean
  tabId: string | null
  startUrl: string
  steps: WorkflowStep[]
}

export interface VideoChapterItem {
  seconds: number
  timestampLabel: string
  title: string
  summary: string
}

export interface VideoDigestResult {
  tabId: string
  url: string
  title: string
  platform: 'bilibili' | 'youtube' | 'html5' | 'page'
  durationSec?: number
  hasTranscript: boolean
  transcriptCount: number
  overview: string
  keyTakeaways: string[]
  chapters: VideoChapterItem[]
  rawTranscriptSnippet: string
}

export interface PageVibeMod {
  id: string
  domain: string
  name: string
  prompt: string
  description: string
  css: string
  js: string
  enabled: boolean
  createdAt: number
  updatedAt: number
}

export interface MemoryRecallMatch {
  id: string
  url: string
  title: string
  snippet: string
  visitedAt: number
  score: number
}

export interface InlineWriterRequest {
  requestId: string
  action: 'polish' | 'expand' | 'shorten' | 'professional' | 'casual' | 'translate' | 'custom'
  customPrompt?: string
  selectedText: string
  surroundingText: string
  fieldLabel: string
  pageTitle: string
  pageUrl: string
}

export interface SmartFormFillResult {
  filledCount: number
  fields: Array<{ label: string; valuePreview: string }>
  message: string
}

// ==================== Ultimate Power Suite (v1.2.0 — 16 Features) ====================

export type PowerHubSection =
  | 'tiles'
  | 'containers'
  | 'privacy'
  | 'archive'
  | 'rss'
  | 'focus'
  | 'apilab'
  | 'device'
  | 'sync'
  | 'shortcuts'

export interface SpaceProxyConfig {
  mode: 'inherit' | 'direct' | 'custom'
  proxyRules?: string
  proxyBypassRules?: string
}

export interface AccountContainer {
  id: string
  updatedAt?: number
  name: string
  color: string
  icon: string
  createdAt: number
}

export interface PrivacyShieldSettings {
  blockWebRtcLeak: boolean
  canvasFingerprintNoise: boolean
  autoDismissCookies: boolean
  blockTrackers: boolean
  disabledDomains: string[]
}

export interface PrivacyShieldTabStats {
  cookiesDismissed: number
  trackersBlocked: number
  fingerprintProtected: boolean
  webrtcProtected: boolean
}

export interface DropShelfItem {
  id: string
  kind: 'text' | 'url' | 'image'
  content: string
  title?: string
  sourceUrl?: string
  pinned?: boolean
  fromClipboard?: boolean
  createdAt: number
}

export type TileLayoutMode = 'single' | '2-col' | '2-row' | '3-left' | '4-grid'

export interface TileLayoutState {
  mode: TileLayoutMode
  tabIds: string[]
  ratioX: number
  ratioY: number
}

export interface TileLayoutPreset {
  id: string
  name: string
  mode: TileLayoutMode
  urls: string[]
  ratioX: number
  ratioY: number
  createdAt: number
}

export interface CustomShortcutsConfig {
  bossKey: string
  commandPalette: string
  screenshot: string
  dropShelf: string
  miniWindow: string
  focusMode: string
}

export interface OfflineArchiveItem {
  id: string
  url: string
  title: string
  domain: string
  excerpt: string
  filePath: string
  byteSize: number
  savedAt: number
  isRead: boolean
  tags: string[]
}

export interface MediaTabPrefs {
  volumes: Record<string, number> // tabId -> 0..300
  siteSpeeds: Record<string, number> // domain -> 0.5..3
}

export interface RssFeedItem {
  id: string
  feedId: string
  feedTitle: string
  title: string
  link: string
  summary: string
  publishedAt: number
  isRead: boolean
}

export interface RssFeedSource {
  id: string
  title: string
  url: string
  siteUrl?: string
  lastFetchedAt?: number
  lastError?: string
}

export interface RssSnapshot {
  feeds: RssFeedSource[]
  items: RssFeedItem[]
}

export interface FocusGuardState {
  active: boolean
  endsAt: number | null
  durationMinutes: number
  blocklist: string[]
  tempAllowedUntil: Record<string, number>
  ambientSound: 'off' | 'rain' | 'fireplace' | 'cafe'
  sessionsCompleted: number
}

export interface ApiLabReplayRequest {
  method: string
  url: string
  headers: Record<string, string>
  body?: string
}

export interface ApiLabReplayResponse {
  ok: boolean
  status: number
  statusText: string
  durationMs: number
  headers: Record<string, string>
  body: string
  error?: string
}

export interface ApiMockRule {
  id: string
  name: string
  urlPattern: string
  status: number
  contentType: string
  body: string
  enabled: boolean
  hitCount: number
}

export interface DeviceEmulationConfig {
  presetId: string
  label: string
  width: number
  height: number
  deviceScaleFactor: number
  mobile: boolean
  userAgent: string
  networkProfile: 'online' | 'fast-3g' | 'slow-3g' | 'offline'
}

export type CloudSyncBackend = 'none' | 'github' | 'webdav' | 'folder'

export interface GithubAccountProfile {
  id: number
  login: string
  name: string
  avatarUrl: string
  htmlUrl: string
}

export type GithubAuthMode = 'local' | 'remote'

export interface GithubDeviceAuthSession {
  mode?: GithubAuthMode
  status: 'idle' | 'pending' | 'authorized' | 'expired' | 'error'
  userCode?: string
  verificationUri?: string
  expiresAt?: number
  intervalSec?: number
  error?: string
}

export interface SyncedDeviceTab {
  id: string
  spaceId: string
  url: string
  title: string
  favicon?: string
  groupId?: string
  isPinned: boolean
  zoomFactor: number
  lastActiveAt: number
}

export interface SyncedDeviceGroup {
  id: string
  name: string
  color: TabGroupColorId
  collapsed: boolean
}

export interface SyncedDeviceSpace {
  id: string
  name: string
  customName: boolean
  isolated: boolean
  activeTabId: string | null
  splitTabId: string | null
  splitRatio: number
  lastActiveAt: number
}

export interface SyncedSessionSnapshot {
  version: 1
  savedAt: number
  activeSpaceId: string
  activeTabId: string | null
  spaces: SyncedDeviceSpace[]
  tabGroups: SyncedDeviceGroup[]
  tabs: SyncedDeviceTab[]
}

export interface SyncedDeviceSnapshot {
  deviceId: string
  deviceName: string
  platform: 'win32' | 'darwin' | 'linux' | 'android'
  appVersion: string
  updatedAt: number
  spaceCount: number
  groupCount: number
  tabCount: number
  session: SyncedSessionSnapshot
}

export type TabHandoffScope = 'all' | 'space' | 'group' | 'tab'

export interface TabHandoffPayload {
  id: string
  fromDeviceId: string
  fromDeviceName: string
  toDeviceId: string
  scope: TabHandoffScope
  label: string
  createdAt: number
  spaceCount: number
  groupCount: number
  tabCount: number
  session: SyncedSessionSnapshot
}

export interface HandoffActivityItem {
  id: string
  direction: 'sent' | 'received'
  peerDeviceName: string
  label: string
  tabCount: number
  groupCount: number
  spaceCount: number
  timestamp: number
  status: 'ok' | 'error'
  detail?: string
}

export interface GithubAuthHealth {
  status: 'checking' | 'valid' | 'retry' | 'offline' | 'expired' | 'missing'
  firstAuthorizedAt?: number
  checkedAt?: number
  retryAt?: number
  retryCount?: number
  incident?: {
    at: number
    version: string
    operation: string
    reason: string
  }
}

export interface CloudSyncConfig {
  backend: CloudSyncBackend
  passphrase: string
  autoSync: boolean
  deviceId: string
  deviceName: string
  githubOAuthClientId: string
  githubAuthHealth?: GithubAuthHealth
  githubAuthEvents?: Array<{ at: number; status: GithubAuthHealth['status'] }>
  githubToken: string
  githubRepo: string // owner/repo
  githubPath: string
  githubUser?: GithubAccountProfile | null
  syncSettings: boolean
  syncTabsAndDevices: boolean
  autoReceiveHandoff: boolean
  handoffPollSeconds: number
  webdavUrl: string
  webdavUsername: string
  webdavPassword: string
  folderPath: string
  lastSyncedAt?: number
  lastHandoffAt?: number
  lastInboxError?: string
  lastStatus?: string
  lastError?: string
  recentHandoffs?: HandoffActivityItem[]
}

export interface CloudSyncResult {
  ok: boolean
  partial?: boolean
  message: string
  syncedAt?: number
  counts?: {
    bookmarks: number
    passwords: number
    workflows: number
    mods: number
    feeds: number
    settingsApplied?: boolean
    spaces?: number
    groups?: number
    tabs?: number
    devices?: number
    handoffsReceived?: number
  }
}

export interface SendTabsToDeviceRequest {
  targetDeviceId: string
  scope: TabHandoffScope
  spaceId?: string
  groupId?: string
  tabId?: string
}

export interface PullDeviceTabsRequest {
  deviceId: string
  mode?: 'new-spaces' | 'merge-current' | 'replace'
  spaceId?: string
  groupId?: string
  tabUrl?: string
  silent?: boolean
}

export interface SyncStatusEvent {
  config: CloudSyncConfig
  auth: GithubDeviceAuthSession
  devices: SyncedDeviceSnapshot[]
}
