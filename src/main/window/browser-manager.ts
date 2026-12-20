import { app, BaseWindow, clipboard, dialog, nativeTheme, WebContentsView, type WebContents } from 'electron'
import { freemem, release } from 'node:os'
import { NavigationWarmup, warmOrigin } from '../session/navigation-warmup'
import { NativeGlass, supportedGlass } from './native-glass'
import { animeScene, type AnimeSceneId } from '@shared/anime'
import { normalizeGlass, type Appearance } from '@shared/glass'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { IPC } from '@shared/ipc-channels'
import {
  BUILTIN_UI_PRESETS,
  DEFAULT_UI_CUSTOMIZATION,
  type AgentControlState,
  type AgentCursorAction,
  type BrowserStateSnapshot,
  type CommandPaletteAction,
  type ContextMenuItem,
  type CustomUiPreset,
  type DevToolsDockMode,
  type DevToolsPanelTab,
  type FindInPageState,
  type LayoutMode,
  type LucentSettings,
  type MediaTabItem,
  type MemoryMetricsSnapshot,
  type MouseGestureAction,
  type OmniboxCommandResult,
  type OmniboxSuggestion,
  type OverlayPopoverAction,
  type OverviewMode,
  type PasswordEntrySummary,
  type PendingPasswordSave,
  type PendingPermissionRequest,
  type SelectionPayload,
  type SessionTemplateSummary,
  type SiteInfoSnapshot,
  type SitePermissionDecision,
  type SitePermissionType,
  type SpaceInfo,
  type SpaceProxyConfig,
  type SyncStatusEvent,
  type TabGroupColorId,
  type TabGroupInfo,
  type TabInfo,
  type TabMemoryInfo,
  type ThemeId,
  type TileLayoutMode
} from '@shared/types'
import { AutopilotAgent } from '@main/ai/autopilot-agent'
import { DataExtractorEngine } from '@main/ai/data-extractor'
import {
  onGraphicsCapabilityChange,
  resolveEffectiveGraphicsTier
} from '@main/system/graphics-capability'
import { DeepResearchEngine } from '@main/ai/deep-research'
import { InlineWriterEngine } from '@main/ai/inline-writer'
import { PageVibeModEngine } from '@main/ai/page-mods'
import { getLucentAppIcon } from '@main/window/app-icon'
import { toggleBilingualTranslate, toggleImmersiveReader } from '@main/ai/reader-translate'
import { SemanticMemoryEngine } from '@main/ai/semantic-memory'
import { VideoDigestEngine } from '@main/ai/video-digest'
import { AiWatchMonitor } from '@main/ai/watch-monitor'
import { WorkflowEngine } from '@main/ai/workflow-engine'
import { CdpManager } from '@main/cdp/cdp-manager'
import { AutofillProfileStore } from '@main/data/autofill-profile-store'
import { BrowserDataStore } from '@main/data/browser-data-store'
import type { NewTabMatch, SearchPhase } from '@shared/new-tab-search'
import {
  buildSearchUrl, localMatches, normalizeUrlInput, suggestedTerms, suggestionUrl
} from '@main/data/search-matches'
import {
  generateStrongPassword,
  getRegistrableBase,
  normalizeOriginAndHost,
  PasswordVaultStore
} from '@main/data/password-vault'
import {
  SessionStore,
  type PersistedSession,
  type PersistedSpace,
  type PersistedTab
} from '@main/data/session-store'
import { AdBlockEngine, extractHostSafe } from '@main/session/adblock-engine'
import { AccountContainerStore, getContainerPartition } from '@main/session/container-store'
import { ExtensionManager } from '@main/session/extension-manager'
import { PrivacyShieldStore } from '@main/session/privacy-shield'
import {
  applyProxyConfigToAllSessions,
  applySpaceProxyOverride,
  applySpellcheckToAllSessions,
  destroyIncognitoSession,
  getAllInitializedSessions,
  getIncognitoPartition,
  getSpacePartition,
  initBrowserSession,
  readySession,
  LUCENT_PARTITION
} from '@main/session/session-manager'
import { CloudSyncEngine } from '@main/sync/cloud-sync'
import { DevPowerLab } from '@main/tools/dev-power-lab'
import { DropShelfManager } from '@main/tools/drop-shelf'
import { FocusGuardManager } from '@main/tools/focus-guard'
import { MediaController } from '@main/tools/media-controller'
import { OfflineArchiveManager } from '@main/tools/offline-archive'
import { RssReaderEngine } from '@main/tools/rss-reader'
import { ScreenshotEngine } from '@main/tools/screenshot-engine'
import { TilePresetStore } from '@main/tools/tile-presets'
import { ShortcutsAndMiniWindowManager } from '@main/window/mini-window'
import {
  normalizeOriginSafe,
  PERMISSION_LABELS,
  SitePermissionsStore
} from '@main/session/site-permissions'
import { SettingsStore } from '@main/settings/settings-store'

import { FileOperations } from '@main/ai-files/operations'
import { AgentDownloads } from '@main/ai-files/downloads'
import { AiTaskService } from '@main/ai/ai-task-service'
import { automatedMode } from '@main/system/automated-mode'
import { PageActivity } from './tab-hibernation'
import {
  beginLoad, planHibernation, recordNetworkFailure, resumePage, retryInitialLoad, setLoadStage, sleepPage, waitForPage, type ManagedTab
} from './tab-lifecycle'
import { addressCalculation, category } from '@shared/address'
import { UtilityOverlay } from './utility-overlay'
import { AgentControlCoordinator } from './agent-control-coordinator'
import { applyLayout, removePane, restoreSelections, selectPane, splitColumns, visibleTabs } from './layout-coordinator'
import {
  activeTabList, sessionSnapshot, spaceList, spaceSnapshot, windowSnapshot,
  type ManagedSpace, type WindowModel
} from './window-snapshot'

import type { SyncedStores } from '@main/storage/synced-stores'

export interface BrowserSharedServices extends SyncedStores {
  windows: () => BrowserManager[]
  adblock: AdBlockEngine
  semanticMemory: SemanticMemoryEngine
  containers: AccountContainerStore
  privacyShield: PrivacyShieldStore
  tilePresets: TilePresetStore
  cloudSync: CloudSyncEngine
  dropShelf: DropShelfManager
  sessions: SessionStore
  tasks: AiTaskService
  files: FileOperations
  agentDownloads: AgentDownloads
  activity: PageActivity
  settings: SettingsStore
  data: BrowserDataStore
  vault: PasswordVaultStore
  permissions: SitePermissionsStore
  extensions: ExtensionManager
}

export interface BrowserWindowOptions {
  restore?: boolean
  incognito?: boolean
  initialUrl?: string
  onCreateWindow?: (opts?: { incognito?: boolean; initialUrl?: string }) => Promise<BrowserManager>
  onBroadcastGlobal?: (fn: (manager: BrowserManager) => void) => void
}

// Exact Modular Header Skeleton metrics shared with Chrome UI CSS
// Single (Proposal A): 56px floating row (38px glass vessels + 9px top/bottom silk breathing room)
// Dual (Proposal C): 84px dual unified full-width Liquid Glass bands (6pt + 36 band1 + 6 gap + 32 band2 + 4pb)
// Vertical (Proposal B): 54px airy floating row + Left VerticalTabRail
// Optional Bookmarks Whisper Ribbon (Ctrl+Shift+B): 26px ribbon + 6px gap = 32px
const TOP_SINGLE_HEADER_HEIGHT = 56
const TOP_DUAL_HEADER_HEIGHT = 84
const TOP_LAYOUT_HEADER_HEIGHT = TOP_SINGLE_HEADER_HEIGHT
const VERTICAL_LAYOUT_HEADER_HEIGHT = 54
const BOOKMARKS_BAR_HEIGHT = 32
const LEFT_RAIL_EXPANDED = 240
const LEFT_RAIL_COLLAPSED = 68
const FRAME_GAP = 12
const VIEWPORT_RADIUS = 17
const SPLIT_DIVIDER_GAP = 10
const PEEK_HEADER_HEIGHT = 44

const OVERLAY_PILL_WIDTH = 382
const OVERLAY_PILL_HEIGHT = 52
const FIND_BAR_WIDTH = 348
const FIND_BAR_HEIGHT = 52
const PASSWORD_BANNER_WIDTH = 348
const PASSWORD_BANNER_HEIGHT = 216
const PERMISSION_PROMPT_WIDTH = 340
const PERMISSION_PROMPT_HEIGHT = 148
const OVERLAY_IDLE_RECLAIM_MS = 45_000

const MAX_CLOSED_STACK = 25
const MAX_TAB_THUMBNAILS = 48
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
const GROUP_COLOR_CYCLE: TabGroupColorId[] = [
  'blue',
  'emerald',
  'violet',
  'amber',
  'rose',
  'cyan',
  'indigo',
  'slate'
]

function friendlyDomainGroupName(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase()
    const known: Record<string, string> = {
      'github.com': 'GitHub',
      'bilibili.com': 'Bilibili',
      'zhihu.com': '知乎',
      'baidu.com': '百度',
      'google.com': 'Google',
      'bing.com': 'Bing',
      'youtube.com': 'YouTube',
      'juejin.cn': '掘金',
      'v2ex.com': 'V2EX',
      'openai.com': 'OpenAI',
      'deepseek.com': 'DeepSeek',
      'figma.com': 'Figma',
      'notion.so': 'Notion',
      'npmjs.com': 'npm',
      'stackoverflow.com': 'StackOverflow'
    }
    for (const [domain, label] of Object.entries(known)) {
      if (host === domain || host.endsWith(`.${domain}`)) return label
    }
    const parts = host.split('.')
    const core = parts.length >= 2 ? parts[parts.length - 2] : parts[0]
    return core ? core[0].toUpperCase() + core.slice(1) : '网页分组'
  } catch {
    return '网页分组'
  }
}

function getRootDomain(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    const host = u.hostname.replace(/^www\./, '').toLowerCase()
    const parts = host.split('.')
    if (parts.length <= 2) return host
    return parts.slice(-2).join('.')
  } catch {
    return null
  }
}

const THEME_WINDOW_BG: Record<Exclude<ThemeId, AnimeSceneId>, string> = {
  alabaster: '#1c3b73',
  graphite: '#090b10',
  mist: '#372e63',
  sage: '#15302a',
  moonlight: '#061d26',
  aurora: '#081a35',
  dawn: '#ffefe2',
  neon: '#16122e'
}

function windowBackground(theme: ThemeId = 'alabaster'): string {
  if (Object.hasOwn(THEME_WINDOW_BG, theme)) return THEME_WINDOW_BG[theme as keyof typeof THEME_WINDOW_BG]
  return animeScene(theme)?.background ?? THEME_WINDOW_BG.alabaster
}

type OverlayMode =
  | 'tab-preview'
  | 'hidden'
  | 'selection'
  | 'command'
  | 'studio'
  | 'find'
  | 'context-menu'
  | 'app-menu'
  | 'bookmarks-popover'
  | 'downloads-popover'
  | 'history-popover'
  | 'memory-popover'
  | 'passwords-popover'
  | 'password-autofill-dropdown'
  | 'password-save-banner'
  | 'omnibox-suggest'
  | 'site-info-popover'
  | 'permission-prompt'
  | 'media-popover'
  | 'tabs-popover'
  | 'group-editor'



function isInternalUrl(url: string): boolean {
  return url.startsWith('lucent://')
}

function getInternalTitle(url: string): string {
  if (url.startsWith('lucent://settings')) return '偏好设置'
  if (url.startsWith('lucent://history')) return '历史记录'
  if (url.startsWith('lucent://bookmarks')) return '书签管理'
  if (url.startsWith('lucent://downloads')) return '下载内容'
  if (url.startsWith('lucent://passwords')) return '密码库'
  if (url.startsWith('lucent://extensions')) return '扩展程序'
  return '新标签页'
}

export class BrowserManager {
  readonly window: BaseWindow
  readonly chromeView: WebContentsView
  readonly cdp: CdpManager
  readonly settings: SettingsStore
  readonly data: BrowserDataStore
  readonly vault: PasswordVaultStore
  readonly permissions: SitePermissionsStore
  readonly autofill: AutofillProfileStore
  readonly extensions: ExtensionManager
  readonly activity: PageActivity
  readonly tasks: AiTaskService
  readonly files: FileOperations
  readonly agentDownloads: AgentDownloads
  private readonly windows: () => BrowserManager[]
  private readonly restore: boolean
  private readonly idPrefix = crypto.randomUUID()
  readonly adblock: AdBlockEngine
  readonly sessions: SessionStore
  readonly semanticMemory: SemanticMemoryEngine
  readonly autopilot: AutopilotAgent
  readonly deepResearch: DeepResearchEngine
  readonly dataExtractor: DataExtractorEngine
  private readonly ownsWatchMonitor: boolean
  readonly watchMonitor: AiWatchMonitor
  readonly workflows: WorkflowEngine
  readonly inlineWriter: InlineWriterEngine
  readonly videoDigest: VideoDigestEngine
  readonly pageMods: PageVibeModEngine
  readonly containers: AccountContainerStore
  readonly privacyShield: PrivacyShieldStore
  readonly mediaController = new MediaController()
  readonly tilePresets: TilePresetStore
  readonly devPowerLab = new DevPowerLab()
  readonly cloudSync: CloudSyncEngine
  readonly screenshot: ScreenshotEngine
  readonly dropShelf: DropShelfManager
  readonly miniWindows: ShortcutsAndMiniWindowManager
  readonly archive: OfflineArchiveManager
  readonly rssReader: RssReaderEngine
  readonly focusGuard: FocusGuardManager
  readonly isIncognito: boolean

  private chromeModalOpen = false
  private dropShelfOpen = false
  private memoryRecallByTab = new Map<string, import('@shared/types').MemoryRecallMatch[]>()

  private incognitoPartition: string | null = null
  private initialUrl?: string
  private onCreateWindow?: (opts?: { incognito?: boolean; initialUrl?: string }) => Promise<BrowserManager>
  private onBroadcastGlobal?: (fn: (manager: BrowserManager) => void) => void
  private unsubVaultChange: (() => void) | null = null
  private unsubExtChange: (() => void) | null = null
  private unsubGraphicsChange: (() => void) | null = null
  private pendingPermissions = new Map<
    string,
    { req: PendingPermissionRequest; callback: (granted: boolean) => void }
  >()
  private permissionSeq = 1
  private omniboxAnchorRect = { x: 480, y: 50, width: 480 }

  private wiredPartitions = new Set<string>()
  private peekView: WebContentsView | null = null
  private peekUrl: string | null = null
  private peekTitle = ''
  private peekLoading = false
  private wiredDevToolsWcs = new WeakSet<WebContents>()
  private disposed = false
  private readonly warmup = new NavigationWarmup()
  private newTabRequest?: AbortController
  private lastViewBounds = new WeakMap<
    WebContentsView,
    { x: number; y: number; width: number; height: number }
  >()
  private semanticTimers = new Map<string, ReturnType<typeof setTimeout>>()

  readonly utility = new UtilityOverlay(this)

  utilityLayout() {
    const space = this.spaces.get(this.activeSpaceId)
    const tiled = !this.spacesOverviewOpen && Boolean(space?.splitTabId || space?.tileLayout?.tabIds.length)
    return { split: Boolean(space?.splitTabId), tiled }
  }
  private _overlayView: WebContentsView | null = null
  private overlayLoadPromise: Promise<WebContentsView> | null = null
  private overlayReclaimTimer: ReturnType<typeof setTimeout> | null = null
  private overlayOpSeq = 0

  private tabs = new Map<string, ManagedTab>()
  private wcIdToTabId = new Map<number, string>()
  private tabOrder: string[] = []
  private tabGroups = new Map<string, TabGroupInfo>()
  private tabGroupOrder: string[] = []
  private spaces = new Map<string, ManagedSpace>()
  private spaceOrder: string[] = []
  private activeSpaceId = 'space-1'
  private overviewMode: OverviewMode = 'closed'
  private pendingOverview?: symbol
  private tabThumbnails = new Map<string, string>()
  private closedTabsStack: Array<{ url: string; title: string }> = []

  private get spacesOverviewOpen(): boolean {
    return this.overviewMode !== 'closed'
  }
  private activeTabId: string | null = null
  private layoutMode: LayoutMode
  private leftRailCollapsed = false
  private sidebarOpen = false
  private sidebarWidth = 396
  private devtoolsOpen = false
  private devtoolsDock: DevToolsDockMode = 'right'
  private devtoolsWidth = 472
  private devtoolsHeight = 300
  private devtoolsTab: DevToolsPanelTab = 'elements'
  private overlayMode: OverlayMode = 'hidden'
  private activeEditingGroupId: string | null = null
  private lastPopoverAnchor = { x: 0, y: TOP_LAYOUT_HEADER_HEIGHT }
  private lastPasswordsPopoverAlign: 'left' | 'right' = 'right'
  private suppressAutofillPopupUntil = 0
  private autofillDropdownState: {
    tabId: string
    fieldType: 'username' | 'password'
    query: string
    selectedIndex: number
    rect: { x: number; y: number; width: number; height: number }
    matches: PasswordEntrySummary[]
    vaultLocked: boolean
    host: string
    origin: string
  } | null = null
  private activeContextMenuId = ''
  private activeContextActions = new Map<string, () => void>()
  private pendingPasswordSaves = new Map<
    string,
    { prompt: PendingPasswordSave; password: string }
  >()
  private passwordPromptSeq = 1
  private findState: FindInPageState = { query: '', activeMatchOrdinal: 0, matches: 0 }
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null
  private pendingBroadcast: 'full' | 'tasks' | null = null
  private resizeLayoutTimer: ReturnType<typeof setTimeout> | null = null
  private lastResizeLayoutAt = 0
  private memorySweepTimer: ReturnType<typeof setInterval> | null = null
  private memoryCheckTimer?: ReturnType<typeof setTimeout>
  private thumbnailTimers = new Map<string, ReturnType<typeof setTimeout>>()
  readonly controls = new AgentControlCoordinator()
  private agentControlSessions = this.controls.sessions
  private agentHandbackWaiters = this.controls.waiters
  private agentStoppedSpaces = this.controls.stopped
  private agentCursorSeq = 1
  private tabSeq = 1
  private groupSeq = 1
  private spaceSeq = 1
  private menuSeq = 1

  constructor(
    settings: SettingsStore,
    data: BrowserDataStore,
    shared?: Partial<BrowserSharedServices>,
    opts?: BrowserWindowOptions
  ) {
    this.settings = settings
    this.data = data
    this.vault = shared?.vault ?? new PasswordVaultStore()
    this.permissions = shared?.permissions ?? new SitePermissionsStore()
    this.autofill = shared?.autofill ?? new AutofillProfileStore()
    this.extensions = shared?.extensions ?? new ExtensionManager()
    this.isIncognito = Boolean(opts?.incognito)
    this.restore = opts?.restore ?? true
    this.windows = shared?.windows ?? (() => [this])
    this.adblock = shared?.adblock ?? new AdBlockEngine()
    this.semanticMemory = shared?.semanticMemory ?? new SemanticMemoryEngine()
    this.containers = shared?.containers ?? new AccountContainerStore()
    this.privacyShield = shared?.privacyShield ?? new PrivacyShieldStore()
    this.tilePresets = shared?.tilePresets ?? new TilePresetStore()
    this.cloudSync = shared?.cloudSync ?? new CloudSyncEngine(this.windows)
    this.rssReader = shared?.rssReader ?? new RssReaderEngine(this.windows)
    this.dropShelf = shared?.dropShelf ?? new DropShelfManager(this.windows)
    this.sessions = shared?.sessions ?? new SessionStore()
    this.tasks = shared?.tasks ?? new AiTaskService()
    this.files = shared?.files ?? new FileOperations()
    this.agentDownloads = shared?.agentDownloads ?? new AgentDownloads(this.files)
    this.activity = shared?.activity ?? new PageActivity()
    this.initialUrl = opts?.initialUrl
    this.onCreateWindow = opts?.onCreateWindow
    this.onBroadcastGlobal = opts?.onBroadcastGlobal

    const initial = settings.get()
    this.layoutMode = initial.layout
    const initialBg = this.isIncognito
      ? '#110e1c'
      : windowBackground(initial.theme)

    this.cdp = new CdpManager(
      (tabId, enabled, count) => {
        const managed = this.tabs.get(tabId)
        if (!managed) return
        managed.info.xRayEnabled = enabled
        managed.info.xRayCount = count
        this.broadcastState()
      },
      (ev) => {
        if (!this.chromeView.webContents.isDestroyed()) {
          this.chromeView.webContents.send(IPC.DEVTOOLS_EVENT, ev)
        }
      }
    )
    this.autopilot = new AutopilotAgent(this)
    this.deepResearch = new DeepResearchEngine(this, () => this.isIncognito ? [this] : this.windows())
    this.dataExtractor = new DataExtractorEngine(this)
    this.ownsWatchMonitor = !shared?.watchMonitor
    this.watchMonitor = shared?.watchMonitor ?? new AiWatchMonitor(this)
    this.workflows = new WorkflowEngine(this, shared?.workflowStore)
    this.inlineWriter = new InlineWriterEngine(this)
    this.videoDigest = new VideoDigestEngine(this)
    this.pageMods = new PageVibeModEngine(this, shared?.modStore)

    this.screenshot = new ScreenshotEngine(this)

    this.archive = new OfflineArchiveManager(this)

    this.focusGuard = new FocusGuardManager(this)
    this.miniWindows = new ShortcutsAndMiniWindowManager(() => BaseWindow.getAllWindows())
    this.unsubVaultChange = this.vault.onChange(() => {
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.send(IPC.VAULT_UPDATED)
      }
      if (this.overlayMode === 'passwords-popover') {
        this.pushPasswordsPopoverPayload()
      }
      this.broadcastState()
    })
    this.unsubExtChange = this.extensions.onChange(() => {
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.send(IPC.EXTENSIONS_UPDATED, this.extensions.list())
      }
      this.broadcastState()
    })
    this.unsubGraphicsChange = onGraphicsCapabilityChange(this.refreshWindowGlass)

    const isMac = process.platform === 'darwin'
    this.window = new BaseWindow({
      width: 1440,
      height: 900,
      minWidth: 980,
      minHeight: 640,
      frame: isMac ? true : false,
      ...(isMac
        ? {
            titleBarStyle: 'hidden' as const,
            trafficLightPosition: { x: 16, y: 19 },
            roundedCorners: true
          }
        : {}),
      show: false,
      icon: getLucentAppIcon(),
      backgroundColor: initialBg,
      title: this.isIncognito ? 'Lucent 无痕窗口' : 'Lucent'
    })

    if (this.isIncognito) {
      this.incognitoPartition = getIncognitoPartition(`${this.window.id}-${Date.now()}`)
      this.ensurePartitionWired(this.incognitoPartition)
    } else {
      this.ensurePartitionWired(LUCENT_PARTITION)
    }

    this.chromeView = new WebContentsView({
      webPreferences: {
        preload: join(__dirname, '../preload/chrome-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: true
      }
    })
    this.chromeView.setBackgroundColor(initialBg)
    if (initial.ui?.surfaceStyle === 'system-glass') this.syncWindowThemeBackground(initial.theme)

    // Keep TopBar DevTools indicator in sync when debugging Lucent internal pages via Chrome native DevTools
    this.chromeView.webContents.on('devtools-opened', () => {
      this.wireNativeDevToolsShortcuts(this.chromeView.webContents)
      this.broadcastState(true)
    })
    this.chromeView.webContents.on('devtools-closed', () => {
      this.broadcastState(true)
    })

    // Auto-recover Chrome shell if its renderer process unexpectedly exits
    this.chromeView.webContents.on('render-process-gone', (_e, details) => {
      if (this.disposed || details.reason === 'clean-exit') return
      console.warn(`[LUCENT] chromeView render-process-gone (${details.reason}), reloading shell...`)
      const devUrl = process.env['ELECTRON_RENDERER_URL']
      if (devUrl) {
        void this.chromeView.webContents.loadURL(`${devUrl}/chrome.html`).catch(() => {})
      } else {
        void this.chromeView.webContents
          .loadFile(join(__dirname, '../renderer/chrome.html'))
          .catch(() => {})
      }
    })

    // Initialize primary default Space
    const initialSpaceId = `space-${this.idPrefix}-${this.spaceSeq++}`
    this.spaces.set(initialSpaceId, {
      id: initialSpaceId,
      name: 'Space',
      customName: false,
      isolated: false,
      activeTabId: null,
      splitTabId: null,
      splitRatio: 0.5,
      lastActiveAt: Date.now(),
      needsAttention: false,
      thumbnailRev: 0
    })
    this.spaceOrder.push(initialSpaceId)
    this.activeSpaceId = initialSpaceId

    // Global Alt+S Space Overview + Ctrl+Tab / Alt+Arrows inside chromeView
    this.chromeView.webContents.on('before-input-event', (event, input) => {
      if (input.isComposing) return
      const key = input.key.toLowerCase()
      if (input.type === 'keyDown' && input.alt && !input.control && !input.meta && key === 's') {
        event.preventDefault()
        this.handleAltSpaceCycle()
        return
      }
      if (
        input.type === 'keyDown' &&
        ((input.alt && !input.control && !input.meta && key === 'arrowleft') ||
          (process.platform === 'darwin' && input.meta && !input.shift && key === '['))
      ) {
        event.preventDefault()
        this.goBack()
        return
      }
      if (
        input.type === 'keyDown' &&
        ((input.alt && !input.control && !input.meta && key === 'arrowright') ||
          (process.platform === 'darwin' && input.meta && !input.shift && key === ']'))
      ) {
        event.preventDefault()
        this.goForward()
        return
      }
      if (input.type === 'keyDown' && (input.control || input.meta) && key === 'tab') {
        event.preventDefault()
        this.cycleTab(input.shift ? -1 : 1)
        return
      }
      if (
        input.type === 'keyUp' &&
        this.spacesOverviewOpen &&
        (key === 'alt' || input.code === 'AltLeft' || input.code === 'AltRight')
      ) {
        if (!this.chromeView.webContents.isDestroyed()) {
          this.chromeView.webContents.send(IPC.SPACES_ALT_RELEASE)
        }
      }
    })

    this.window.contentView.addChildView(this.chromeView)

    const applyWindowResize = (): void => {
      if (this.disposed || this.window.isDestroyed() || this.window.isMinimized()) return
      if (
        this.overlayMode === 'selection' ||
        this.overlayMode === 'context-menu' ||
        this.overlayMode === 'tab-preview' ||
        this.overlayMode === 'omnibox-suggest'
      ) {
        this.hideOverlay()
      } else if (this.overlayMode === 'find') {
        this.positionFindBar()
      } else if (this.overlayMode === 'password-save-banner') {
        this.positionPasswordSaveBanner()
      } else if (this.overlayMode === 'permission-prompt') {
        this.positionPermissionPrompt()
      } else if (this.overlayMode !== 'hidden') {
        this.positionFullOverlay()
        if (this.overlayMode === 'studio') this.pushStudioPayload()
      }
      this.layoutViews()
    }

    // Windows can restore the previous content size without emitting a resize event.
    this.window.on('minimize', () => this.broadcastState(true, false))
    this.window.on('restore', () => {
      applyWindowResize()
      this.broadcastState(true, false)
    })
    this.window.on('resize', () => {
      const isSoftware = this.getEffectiveGraphicsInfo().tier === 'software'
      const leadingGap = isSoftware ? 24 : 10
      const trailingGap = isSoftware ? 32 : 16
      const now = Date.now()
      if (now - this.lastResizeLayoutAt >= leadingGap) {
        this.lastResizeLayoutAt = now
        applyWindowResize()
      }
      if (this.resizeLayoutTimer) clearTimeout(this.resizeLayoutTimer)
      this.resizeLayoutTimer = setTimeout(() => {
        this.resizeLayoutTimer = null
        this.lastResizeLayoutAt = Date.now()
        applyWindowResize()
      }, trailingGap)
    })
    this.window.on('maximize', () => {
      this.layoutViews()
      if (this.isModalOverlayMode()) this.positionFullOverlay()
      this.broadcastState()
    })
    this.window.on('unmaximize', () => {
      this.layoutViews()
      if (this.isModalOverlayMode()) this.positionFullOverlay()
      this.broadcastState()
    })
    this.window.on('blur', () => {
      if (this.overlayMode !== 'find' && this.overlayMode !== 'permission-prompt') {
        this.hideOverlay()
      }
    })
    this.window.on('close', () => {
      this.settings.flushGlassLevels()
      this.saveSessionNow()
      this.disposeAllResources()
    })
    this.window.on('closed', () => {
      nativeTheme.off('updated', this.refreshWindowGlass)
      this.disposeAllResources()
    })

    // Periodic LRU Memory Saver sweep (every 30s)
    this.memorySweepTimer = setInterval(() => {
      this.reclaimIdleTasks()
      this.enforceMemoryLimits()
    }, 30_000)
  }

  async init(): Promise<void> {
    nativeTheme.on('updated', this.refreshWindowGlass)
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) {
      await this.chromeView.webContents.loadURL(`${devUrl}/chrome.html`)
    } else {
      await this.chromeView.webContents.loadFile(join(__dirname, '../renderer/chrome.html'))
    }

    this.layoutViews()
    const shouldRestore = this.restore && !this.isIncognito &&
      !this.initialUrl &&
      (!this.isAutomatedTestMode() || process.env['LUCENT_CAPTURE_REAL_SESSION'] === '1') &&
      this.settings.get().browser.restoreSession !== false
    const savedSession = shouldRestore ? this.sessions.loadLastSession() : null
    if (savedSession) {
      this.restoreFromPersistedSession(savedSession)
    } else {
      const startUrl = this.initialUrl || this.settings.get().browser.homepage || 'lucent://newtab'
      this.createTab(startUrl, true)
    }

    if (
      process.env['LUCENT_MCP_VERIFY'] !== '1' &&
      process.env['LUCENT_SMOKE_TEST'] !== '1' &&
      process.env['LUCENT_CDP_VERIFY'] !== '1' &&
      process.env['LUCENT_MEM_BENCH'] !== '1' &&
      process.env['LUCENT_LOAD_BENCH'] !== '1' &&
      !process.env['LUCENT_CAPTURE_PATH']
    ) {
      this.window.show()
      this.window.focus()
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.focus()
      }
      this.layoutViews()
    } else if (process.env['LUCENT_CAPTURE_PATH']) {
      this.window.showInactive()
      this.layoutViews()
    }
  }

  saveSessionNow(): void {
    if (!this.isIncognito && !this.isAutomatedTestMode() && this.tabOrder.length > 0) {
      this.sessions.saveImmediate(this.deviceSession())
    }
  }

  disposeAllResources(): void {
    if (this.disposed) return
    this.disposed = true

    for (const waiters of this.agentHandbackWaiters.values()) {
      for (const resolveWaiter of waiters) {
        try {
          resolveWaiter('stopped')
        } catch {
          // Ignore
        }
      }
    }
    this.agentDownloads.detach(this)
    this.agentHandbackWaiters.clear()
    this.agentControlSessions.clear()
    this.agentStoppedSpaces.clear()

    this.autopilot.stop()
    this.deepResearch.stop()
    this.workflows.stopRun()
    if (this.ownsWatchMonitor) this.watchMonitor.dispose()

    this.newTabRequest?.abort()
    this.warmup.clear()
    this.focusGuard.dispose()
    this.miniWindows.dispose()
    this.unsubVaultChange?.()
    this.unsubVaultChange = null
    this.unsubExtChange?.()
    this.unsubExtChange = null
    this.unsubGraphicsChange?.()
    this.unsubGraphicsChange = null
    for (const pending of this.pendingPermissions.values()) {
      try {
        pending.callback(false)
      } catch {
        // Ignore
      }
    }
    this.pendingPermissions.clear()

    clearTimeout(this.memoryCheckTimer)
    if (this.memorySweepTimer) {
      clearInterval(this.memorySweepTimer)
      this.memorySweepTimer = null
    }
    this.cancelBroadcast()
    if (this.resizeLayoutTimer) {
      clearTimeout(this.resizeLayoutTimer)
      this.resizeLayoutTimer = null
    }
    this.wcIdToTabId.clear()
    for (const t of this.thumbnailTimers.values()) {
      clearTimeout(t)
    }
    this.thumbnailTimers.clear()
    for (const t of this.semanticTimers.values()) {
      clearTimeout(t)
    }
    this.semanticTimers.clear()
    this.clearOverlayReclaimTimer()


    const safeCloseView = (view: WebContentsView | null): void => {
      if (!view) return
      try {
        if (!this.window.isDestroyed()) {
          this.window.contentView.removeChildView(view)
        }
      } catch {
        // Not attached
      }
      try {
        if (!view.webContents.isDestroyed()) {
          view.webContents.close({ waitForBeforeUnload: false })
        }
      } catch {
        // Already destroyed
      }
    }

    this.utility.dispose()
    safeCloseView(this.peekView)
    this.peekView = null

    safeCloseView(this._overlayView)
    this._overlayView = null
    this.overlayLoadPromise = null

    for (const tab of this.tabs.values()) {
      clearTimeout(tab.agentSurfaceTimer)
      this.cdp.unregisterTab(tab.info.id)
      if (tab.view) {
        safeCloseView(tab.view)
        tab.view = null
      }
    }

    safeCloseView(this.chromeView)

    if (this.isIncognito && this.incognitoPartition) {
      void destroyIncognitoSession(this.incognitoPartition)
    }
  }

  ownsWebContents(wc: WebContents): boolean {
    if (!this.chromeView.webContents.isDestroyed() && this.chromeView.webContents === wc) return true
    if (this._overlayView && !this._overlayView.webContents.isDestroyed() && this._overlayView.webContents === wc) {
      return true
    }
    if (this.peekView && !this.peekView.webContents.isDestroyed() && this.peekView.webContents === wc) {
      return true
    }
    for (const tab of this.tabs.values()) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        if (tab.view.webContents === wc || tab.view.webContents.devToolsWebContents === wc) {
          return true
        }
      }
    }
    if (!this.chromeView.webContents.isDestroyed() && this.chromeView.webContents.devToolsWebContents === wc) {
      return true
    }
    return false
  }

  private lastTopHeaderMode: 'single' | 'dual' = 'single'

  private collapsedTab?: string
  private privateReading = new Set<string>()

  private readingHost(): string | undefined {
    const tab = this.tabs.get(this.activeTabId ?? '')?.info
    if (!tab || tab.isInternal || !/^https?:\/\//i.test(tab.url)) return
    return normalizeOriginAndHost(tab.url)?.host
  }

  private readingEnabled(host: string): boolean {
    return this.isIncognito ? this.privateReading.has(host) : this.settings.readsImmersively(host)
  }

  toggleImmersive(host: string): void {
    if (!host || host !== this.readingHost()) return
    const cur = this.settings.get()
    const sites = this.isIncognito ? this.privateReading : new Set(cur.readingSites)
    const enabled = !sites.has(host)
    if (enabled) sites.add(host)
    else sites.delete(host)
    if (!this.isIncognito) this.settings.save({ ...cur, readingSites: [...sites] })
    this.hideOverlay()
    this.collapseHeader(enabled)
    if (this.isIncognito) this.syncReading()
    else {
      this.syncReading()
      this.chromeView.webContents.send(IPC.SETTINGS_UPDATED, this.settings.get())
      this.onBroadcastGlobal?.(other => {
        if (other === this || other.isIncognito) return
        other.syncReading()
        other.chromeView.webContents.send(IPC.SETTINGS_UPDATED, other.settings.get())
      })
    }
  }

  private syncReading(): void {
    const host = this.readingHost()
    if (!host || !this.activeTabId) return
    const enabled = this.readingEnabled(host)
    if (!enabled && this.collapsedTab) return this.collapseHeader(false)
    this.getTabWebContents(this.activeTabId)?.send?.('page:reading-enabled', enabled, !!this.collapsedTab)
  }

  collapseHeader(hide: boolean): void {
    const host = this.readingHost()
    if (hide && (!host || !this.readingEnabled(host) || this.overlayMode !== 'hidden' ||
        this.spacesOverviewOpen || this.utilityLayout().tiled || this.chromeModalOpen)) return
    const next = hide ? this.activeTabId ?? undefined : undefined
    if (this.collapsedTab === next) return
    this.collapsedTab = next
    this.syncReading()
    this.layoutViews()
    this.broadcastState(true, false)
  }

  private getHeaderHeight(): number {
    if (this.collapsedTab && this.collapsedTab === this.activeTabId) return 26
    const cur = this.settings.get()
    const mode = cur.ui?.headerMode ?? (this.layoutMode === 'vertical' ? 'vertical' : 'single')
    const base =
      mode === 'vertical'
        ? VERTICAL_LAYOUT_HEADER_HEIGHT
        : mode === 'dual'
          ? TOP_DUAL_HEADER_HEIGHT
          : TOP_SINGLE_HEADER_HEIGHT
    return base + (cur.browser.showBookmarksBar ? BOOKMARKS_BAR_HEIGHT : 0)
  }

  sendToast(message: string, tone: 'info' | 'success' | 'warn' = 'info'): void {
    if (this.chromeView.webContents.isDestroyed()) return
    this.chromeView.webContents.send(IPC.CHROME_TOAST, { message, tone })
  }

  private readonly windowGlass = new NativeGlass()

  private readonly refreshWindowGlass = (): void => {
    if (this.window.isDestroyed()) return
    this.syncWindowThemeBackground(this.settings.get().theme)
    this.sendAppearance()
    this.broadcastState(true, false)
  }

  syncWindowThemeBackground(theme: ThemeId): void {
    const wantsSystem = this.settings.get().ui.surfaceStyle === 'system-glass'
    const reduced = this.isIncognito || nativeTheme.prefersReducedTransparency ||
      nativeTheme.shouldUseHighContrastColors || this.getEffectiveGraphicsInfo().tier === 'software'
    const target = wantsSystem ? supportedGlass(process.platform, release(), reduced) : 'none'
    const bg = this.isIncognito ? '#110e1c' : windowBackground(theme)
    this.windowGlass.apply(this.window, this.chromeView, target, bg)
  }

  getAppearance(): Appearance {
    const { ui, theme, performance } = this.settings.get()
    return {
      theme,
      glass: normalizeGlass(ui),
      graphicsTier: this.getEffectiveGraphicsInfo().tier,
      systemActive: this.windowGlass.active,
      staticBackdrop: performance.backdropMode === 'static'
    }
  }

  private sendAppearance(): void {
    const visual = this.getAppearance()
    for (const view of [this.chromeView, this._overlayView]) {
      if (view && !view.webContents.isDestroyed()) view.webContents.send(IPC.APPEARANCE, visual)
    }
    this.utility.syncAppearance(visual)
  }

  private updateGlassLevel(field: 'glassOpacity' | 'glassBlur', value: number): void {
    if (!this.settings.stageGlassLevel(field, value)) return
    this.sendAppearance()
    this.onBroadcastGlobal?.(other => {
      if (other !== this) other.sendAppearance()
    })
  }

  private getEffectiveGraphicsInfo(): { tier: 'gpu' | 'software'; reason: string } {
    return resolveEffectiveGraphicsTier(this.settings.get().performance?.graphicsMode)
  }

  private syncGraphicsTierToOverlay(view?: WebContentsView | null): void {
    const target = view ?? this._overlayView
    if (!target || target.webContents.isDestroyed()) return
    target.webContents.send(IPC.APPEARANCE, this.getAppearance())
  }

  private windowModel(): WindowModel {
    return {
      tabs: this.tabs, tabOrder: this.tabOrder,
      spaces: this.spaces, spaceOrder: this.spaceOrder,
      tabGroups: this.tabGroups, tabGroupOrder: this.tabGroupOrder,
      activeSpaceId: this.activeSpaceId, activeTabId: this.activeTabId
    }
  }

  private syncPageCovers(): void {
    if (!this.activeTabId || this.spacesOverviewOpen) return
    const space = this.spaces.get(this.activeSpaceId)
    const tiled = space?.tileLayout && space.tileLayout.mode !== 'single'
    for (const id of visibleTabs(this.activeTabId, space)) {
      const tab = this.tabs.get(id)
      const view = tab?.view
      if (!view || view.webContents.isDestroyed() || !view.getVisible) continue
      const show = Boolean(tiled || !tab.info.pageCover)
      if (view.getVisible() !== show) view.setVisible(show)
    }
  }

  private enrichTab(info: TabInfo, lastActiveAt: number, id: string): TabInfo {
    return {
      ...info,
      savedPasswordCount: info.isInternal ? 0 : this.vault.countMatchesForSite(info.url, info.spaceId),
      hasPendingPasswordSave: Boolean(this.pendingPasswordSaves.get(id)),
      lastActiveAt,
      volumePercent: this.mediaController.getTabVolume(info.id)
    }
  }

  getStateSnapshot(): BrowserStateSnapshot {
    const { showBookmarksBar, graphicsMode } = this.settings.getWindowPreferences()
    const graphics = resolveEffectiveGraphicsTier(graphicsMode)
    return {
      ...windowSnapshot(this.windowModel(), this.enrichTab.bind(this)),
      overviewMode: this.overviewMode,
      spacesOverviewOpen: this.spacesOverviewOpen,
      peekUrl: this.peekUrl,
      peekTitle: this.peekTitle,
      peekLoading: this.peekLoading,
      adBlockTotalBlocked: this.adblock.getTotalBlocked(),
      vaultLocked: this.vault.isLocked(),
      vaultHasMasterPassword: this.vault.hasMasterPassword(),
      isIncognito: this.isIncognito,
      showBookmarksBar,
      extensionsCount: this.extensions.getEnabledCount(),
      layoutMode: this.layoutMode,
      leftRailCollapsed: this.leftRailCollapsed,
      sidebarOpen: this.sidebarOpen,
      sidebarWidth: this.sidebarWidth,
      devtoolsOpen: this.isActiveDevToolsOpen(),
      devtoolsDock: this.devtoolsDock,
      devtoolsWidth: this.devtoolsWidth,
      devtoolsHeight: this.devtoolsHeight,
      devtoolsTab: this.devtoolsTab,
      isMaximized: this.window.isMaximized(),
      canReopenClosedTab: this.closedTabsStack.length > 0,
      activeDownloadsCount: this.data.getActiveDownloadCount(),
      aiTasks: this.isIncognito ? [] : this.tasks.list(),
      activeSpaceAgentControl: this.agentControlSessions.get(this.activeSpaceId) ?? null,
      containers: this.containers.list(),
      focusGuard: this.focusGuard.getState(),
      graphicsTier: graphics.tier,
      systemGlassActive: this.windowGlass.active,
      readingHost: this.collapsedTab ? this.readingHost() : undefined,
      headerCollapsed: Boolean(this.collapsedTab && this.collapsedTab === this.activeTabId),
      studioOpen: this.overlayMode === 'studio',
      windowMinimized: this.window.isMinimized(),
      graphicsReason: graphics.reason
    }
  }

  private isAutomatedTestMode(): boolean {
    return automatedMode === true
  }

  private ensurePartitionWired(partition: string): void {
    if (this.wiredPartitions.has(partition)) return
    this.wiredPartitions.add(partition)
    const sess = initBrowserSession(partition)
    if (!this.isIncognito) {
      void this.extensions.attachToSession(sess)
    }

    this.agentDownloads.attach(sess, this)

    const httpFilter = { urls: ['http://*/*', 'https://*/*'] }
    sess.webRequest.onBeforeRequest(httpFilter, (details, callback) => {
      const { enabled, allowlist } = this.settings.getAdBlockPolicy()
      let pageHost = ''
      let matchedTab: ManagedTab | undefined
      if (details.webContentsId) {
        const mappedTabId = this.wcIdToTabId.get(details.webContentsId)
        if (mappedTabId) {
          const candidate = this.tabs.get(mappedTabId)
          if (candidate?.view && !candidate.view.webContents.isDestroyed()) {
            matchedTab = candidate
            if (enabled && details.resourceType !== 'mainFrame') {
              pageHost = extractHostSafe(candidate.info.url)
            }
          } else {
            this.wcIdToTabId.delete(details.webContentsId)
          }
        }
      }

      const blocked = this.adblock.shouldBlock({
        url: details.url,
        resourceType: details.resourceType,
        pageHost,
        enabled,
        allowlist,
        webContentsId: details.webContentsId
      })
      if (blocked) {
        if (matchedTab) {
          matchedTab.info.blockedCount = this.adblock.getBlockedForWebContents(details.webContentsId)
          this.broadcastState(false, false)
        }
        callback({ cancel: true })
        return
      }

      if (details.uploadData?.length && details.webContentsId) {
        const id = this.windows().concat(this).map(m => m.wcIdToTabId.get(details.webContentsId!)).find(Boolean)
        this.activity.upload(details.id, id)
      }
      this.cdp.handleWebRequestBefore({
        id: details.id,
        webContentsId: details.webContentsId,
        url: details.url,
        method: details.method,
        resourceType: details.resourceType,
        timestamp: details.timestamp,
        uploadData: details.uploadData
      })
      callback({})
    })

    sess.webRequest.onSendHeaders(httpFilter, (details) => {
      this.cdp.handleWebRequestSendHeaders({
        id: details.id,
        webContentsId: details.webContentsId,
        url: details.url,
        method: details.method,
        requestHeaders: details.requestHeaders
      })
    })
    sess.webRequest.onResponseStarted(httpFilter, (details) => {
      this.cdp.handleWebRequestResponseStarted({
        id: details.id,
        webContentsId: details.webContentsId,
        url: details.url,
        statusCode: details.statusCode,
        statusLine: details.statusLine,
        responseHeaders: details.responseHeaders,
        fromCache: details.fromCache
      })
    })
    sess.webRequest.onCompleted(httpFilter, (details) => {
      this.activity.upload(details.id)
      this.cdp.handleWebRequestCompleted({
        id: details.id,
        webContentsId: details.webContentsId,
        statusCode: details.statusCode,
        timestamp: details.timestamp,
        fromCache: details.fromCache,
        responseHeaders: details.responseHeaders
      })
    })
    sess.webRequest.onErrorOccurred(httpFilter, (details) => {
      this.activity.upload(details.id)
      this.cdp.handleWebRequestError({
        id: details.id,
        webContentsId: details.webContentsId,
        error: details.error,
        timestamp: details.timestamp
      })
    })
  }

  broadcastState(immediate = false, persistSession = true): void {
    if (this.disposed) return
    this.syncPageCovers()
    this.utility.render()
    if (persistSession && !this.isIncognito && !this.isAutomatedTestMode() && this.tabOrder.length > 0) {
      this.sessions.scheduleSave(() => this.deviceSession())
      this.cloudSync?.markSessionDirty()
    }
    this.queueBroadcast('full', immediate)
  }

  broadcastTasks(): void {
    if (!this.isIncognito) this.queueBroadcast('tasks', false)
  }

  private cancelBroadcast(): void {
    if (this.broadcastTimer) clearTimeout(this.broadcastTimer)
    this.broadcastTimer = null
    this.pendingBroadcast = null
  }

  private queueBroadcast(kind: 'full' | 'tasks', immediate: boolean): void {
    if (this.disposed || this.chromeView.webContents.isDestroyed()) return
    if (immediate) {
      this.cancelBroadcast()
      this.chromeView.webContents.send(IPC.STATE_UPDATED, this.getStateSnapshot())
      return
    }
    // The full payload already includes the latest tasks, regardless of enqueue order.
    if (this.pendingBroadcast !== 'full') this.pendingBroadcast = kind
    if (this.broadcastTimer) return
    this.broadcastTimer = setTimeout(() => {
      const next = this.pendingBroadcast
      this.pendingBroadcast = null
      this.broadcastTimer = null
      const wc = this.chromeView.webContents
      if (this.disposed || wc.isDestroyed()) return
      if (next === 'full') wc.send(IPC.STATE_UPDATED, this.getStateSnapshot())
      else if (next === 'tasks' && !this.isIncognito) wc.send(IPC.AI_TASKS_UPDATED, this.tasks.list())
    }, 16)
  }

  broadcastNotes(): void {
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send(IPC.NOTES_UPDATED, this.data.listNotes())
    }
  }

  emitSyncStatus(event: SyncStatusEvent): void {
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send(IPC.SYNC_STATUS_UPDATED, event)
    }
  }

  /**
   * Extracts portable browser configuration safe to sync across Windows / macOS devices.
   * Deliberately excludes machine-local secrets (AI API keys, MCP port/token, proxy, GPU tier).
   */
  getPortableSettingsSnapshot(): Partial<LucentSettings> {
    const cur = this.settings.get()
    return {
      theme: cur.theme,
      layout: cur.layout,
      searchEngine: cur.searchEngine,
      defaultModel: cur.defaultModel,
      browser: { ...cur.browser },
      ui: JSON.parse(JSON.stringify(cur.ui)),
      performance: {
        memorySaverEnabled: cur.performance.memorySaverEnabled,
        idleHibernateMinutes: cur.performance.idleHibernateMinutes,
        maxActiveTabs: cur.performance.maxActiveTabs,
        backdropMode: cur.performance.backdropMode,
        graphicsMode: cur.performance.graphicsMode
      },

    }
  }

  applySyncedPortableSettings(portable: Partial<LucentSettings>): void {
    if (!portable || typeof portable !== 'object') return
    const cur = this.settings.get()
    const next: LucentSettings = {
      ...cur,
      theme: portable.theme ?? cur.theme,
      layout: portable.layout ?? cur.layout,
      searchEngine: portable.searchEngine ?? cur.searchEngine,
      defaultModel: portable.defaultModel ?? cur.defaultModel,
      browser: portable.browser ? { ...cur.browser, ...portable.browser } : cur.browser,
      ui: portable.ui ? { ...cur.ui, ...portable.ui } : cur.ui,
      performance: portable.performance
        ? {
            ...cur.performance,
            memorySaverEnabled:
              portable.performance.memorySaverEnabled ?? cur.performance.memorySaverEnabled,
            idleHibernateMinutes:
              portable.performance.idleHibernateMinutes ?? cur.performance.idleHibernateMinutes,
            maxActiveTabs: portable.performance.maxActiveTabs ?? cur.performance.maxActiveTabs
            // Preserve machine-local backdropMode & graphicsMode so a GPU desktop won't degrade a no-GPU laptop
          }
        : cur.performance,

    }
    this.settings.save(next)
    if (next.layout !== this.layoutMode) {
      this.layoutMode = next.layout
    }
    this.broadcastSettings()
    this.layoutViews()
    this.broadcastState(true)
  }

  broadcastBookmarks(): void {
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send(IPC.BOOKMARKS_UPDATED, this.data.listBookmarks())
    }
    if (this.overlayMode === 'bookmarks-popover') {
      this.pushBookmarksPopoverPayload()
    } else if (this.overlayMode === 'app-menu') {
      this.pushAppMenuPayload()
    }
  }

  broadcastDownloads(): void {
    const items = this.data.listDownloads()
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send(IPC.DOWNLOADS_UPDATED, items)
    }
    if (this.overlayMode === 'downloads-popover') {
      this.pushDownloadsPopoverPayload()
    }
  }

  broadcastSettings(propagate = true): void {
    const next = this.settings.get()
    this.syncReading()
    this.syncWindowThemeBackground(next.theme)
    this.sendAppearance()
    const desiredLayout: LayoutMode = next.ui?.headerMode === 'vertical' ? 'vertical' : 'top'
    if (next.ui?.headerMode === 'single' || next.ui?.headerMode === 'dual') {
      this.lastTopHeaderMode = next.ui.headerMode
    }
    if (desiredLayout !== this.layoutMode) {
      this.layoutMode = desiredLayout
    }
    void applyProxyConfigToAllSessions(next.proxy)
    applySpellcheckToAllSessions(
      next.browser.spellcheckEnabled !== false,
      next.browser.spellcheckLanguages ?? ['en-US']
    )
    this.layoutViews()
    this.broadcastState()
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.send(IPC.SETTINGS_UPDATED, next)
    }
    if (this.overlayMode === 'studio') {
      this.pushStudioPayload()
    }
    if (propagate && this.onBroadcastGlobal) {
      this.onBroadcastGlobal((other) => {
        if (other !== this) other.broadcastSettings(false)
      })
    }
  }

  getTabWebContents(tabId: string): WebContents | null {
    const tab = this.tabs.get(tabId)
    if (!tab?.view || tab.view.webContents.isDestroyed()) return null
    return tab.view.webContents
  }

  getTabInfo(tabId: string): TabInfo | null {
    return this.tabs.get(tabId)?.info ?? null
  }

  findTabIdByWebContents(wc: WebContents): string | null {
    for (const [id, tab] of this.tabs.entries()) {
      if (tab.view && tab.view.webContents === wc) return id
    }
    return null
  }

  setSidebar(open: boolean, width?: number): void {
    const openChanged = open !== this.sidebarOpen
    this.sidebarOpen = open
    if (typeof width === 'number' && Number.isFinite(width)) {
      this.sidebarWidth = Math.max(330, Math.min(680, Math.round(width)))
    }
    if (this.overlayMode === 'find') {
      this.positionFindBar()
    } else if (this.overlayMode === 'password-save-banner') {
      this.positionPasswordSaveBanner()
    } else if (openChanged) {
      this.hideOverlay()
    }
    this.layoutViews(!openChanged)
    this.broadcastState(true)
  }

  private isActiveDevToolsOpen(): boolean {
    const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
    if (wc && !wc.isDestroyed()) {
      return wc.isDevToolsOpened()
    }
    if (!this.chromeView.webContents.isDestroyed()) {
      return this.chromeView.webContents.isDevToolsOpened()
    }
    return false
  }

  private wireNativeDevToolsShortcuts(hostWc: WebContents): void {
    const dtWc = hostWc.devToolsWebContents
    if (!dtWc || dtWc.isDestroyed() || this.wiredDevToolsWcs.has(dtWc)) return
    this.wiredDevToolsWcs.add(dtWc)
    dtWc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      const key = input.key.toLowerCase()
      const isCloseCombo =
        key === 'f12' ||
        ((input.control || input.meta) && input.shift && key === 'i') ||
        (process.platform === 'darwin' && input.meta && input.alt && key === 'i')
      if (isCloseCombo) {
        event.preventDefault()
        if (!hostWc.isDestroyed() && hostWc.isDevToolsOpened()) {
          hostWc.closeDevTools()
        }
      }
    })
  }

  getEmbeddedDevToolsWebContents(): WebContents | null {
    const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
    const dtWc = wc && !wc.isDestroyed() ? wc.devToolsWebContents : null
    if (dtWc && !dtWc.isDestroyed()) return dtWc
    const chromeDt = !this.chromeView.webContents.isDestroyed()
      ? this.chromeView.webContents.devToolsWebContents
      : null
    return chromeDt && !chromeDt.isDestroyed() ? chromeDt : null
  }

  setDevTools(opts: {
    open?: boolean
    dock?: DevToolsDockMode
    width?: number
    height?: number
    tab?: DevToolsPanelTab
  }): void {
    if (opts.dock === 'right' || opts.dock === 'bottom') this.devtoolsDock = opts.dock
    if (opts.tab) this.devtoolsTab = opts.tab

    const targetId = this.activeTabId
    const wc = targetId ? this.getTabWebContents(targetId) : null
    if (opts.open === false) {
      if (wc && !wc.isDestroyed() && wc.isDevToolsOpened()) {
        wc.closeDevTools()
      } else if (!this.chromeView.webContents.isDestroyed() && this.chromeView.webContents.isDevToolsOpened()) {
        this.chromeView.webContents.closeDevTools()
      }
      this.devtoolsOpen = false
      this.broadcastState(true)
      return
    }

    if (opts.open === true || opts.dock) {
      const mode: 'right' | 'bottom' | 'detach' = opts.dock ?? this.devtoolsDock
      if (targetId && wc && !wc.isDestroyed()) {
        this.cdp.detachForNativeDevTools(targetId)
        wc.openDevTools({ mode })
      } else if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.openDevTools({ mode: 'detach' })
      }
      this.broadcastState(true)
    }
  }

  /**
   * High-frequency zero-jank live divider resize path (fire-and-forget IPC).
   * Updates only affected WebContentsView bounds — never detaches/re-attaches native views,
   * never rebuilds persisted session, and never floods React with 82-tab state broadcasts.
   */
  resizeLayoutLive(payload: {
    target: 'devtools' | 'sidebar' | 'split'
    width?: number
    height?: number
    ratio?: number
  }): void {
    const [winW] = this.window.getContentSize()
    let changed = false

    if (payload.target === 'sidebar' && this.sidebarOpen) {
      if (typeof payload.width === 'number' && Number.isFinite(payload.width)) {
        const nextW = Math.max(330, Math.min(680, Math.round(payload.width)))
        if (nextW !== this.sidebarWidth) {
          this.sidebarWidth = nextW
          changed = true
        }
      }
    } else if (payload.target === 'split') {
      const space = this.spaces.get(this.activeSpaceId)
      if (space && typeof payload.ratio === 'number' && Number.isFinite(payload.ratio)) {
        const nextRatio = Math.round(Math.max(0.28, Math.min(0.72, payload.ratio)) * 10000) / 10000
        if (nextRatio !== space.splitRatio) {
          space.splitRatio = nextRatio
          if (space.tileLayout?.mode === '2-col') space.tileLayout.ratioX = space.splitRatio
          changed = true
        }
      }
    }

    if (!changed) return

    this.layoutViews(true)
    if (this.overlayMode === 'find') {
      this.positionFindBar()
    } else if (this.overlayMode === 'password-save-banner') {
      this.positionPasswordSaveBanner()
    }
  }

  openDevTools(tabId?: string, _panelTab?: DevToolsPanelTab): void {
    const targetId = tabId && this.tabs.has(tabId) ? tabId : this.activeTabId
    if (targetId && targetId !== this.activeTabId) {
      this.switchTab(targetId)
    }
    const wc = targetId ? this.getTabWebContents(targetId) : null
    if (targetId && wc && !wc.isDestroyed()) {
      if (wc.isDevToolsOpened()) {
        wc.closeDevTools()
      } else {
        this.cdp.detachForNativeDevTools(targetId)
        wc.openDevTools({ mode: 'right' })
      }
      this.broadcastState(true)
      return
    }
    if (!this.chromeView.webContents.isDestroyed()) {
      if (this.chromeView.webContents.isDevToolsOpened()) {
        this.chromeView.webContents.closeDevTools()
      } else {
        this.chromeView.webContents.openDevTools({ mode: 'detach' })
      }
      this.broadcastState(true)
    }
  }

  openNativeDevTools(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const wc = this.getTabWebContents(id)
    if (wc && !wc.isDestroyed()) {
      this.cdp.detachForNativeDevTools(id)
      wc.openDevTools({ mode: 'detach' })
    } else if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.openDevTools({ mode: 'detach' })
    }
    this.broadcastState(true)
  }

  inspectElementAt(tabId: string, x: number, y: number): void {
    if (tabId !== this.activeTabId) {
      this.switchTab(tabId)
    }
    const wc = this.getTabWebContents(tabId)
    if (wc && !wc.isDestroyed()) {
      this.cdp.detachForNativeDevTools(tabId)
      wc.inspectElement(Math.round(x), Math.round(y))
      this.broadcastState(true)
    }
  }

  setLeftRailCollapsed(collapsed: boolean): void {
    this.leftRailCollapsed = collapsed
    this.hideOverlay()
    this.layoutViews()
    this.syncGraphicsTierToOverlay()
    this.broadcastState()
  }

  setLayoutMode(mode: LayoutMode): void {
    this.layoutMode = mode
    const cur = this.settings.get()
    if (cur.ui.headerMode === 'single' || cur.ui.headerMode === 'dual') {
      this.lastTopHeaderMode = cur.ui.headerMode
    }
    const nextHeaderMode = mode === 'vertical' ? 'vertical' : this.lastTopHeaderMode
    if (cur.layout !== mode || cur.ui.headerMode !== nextHeaderMode) {
      this.settings.save({
        ...cur,
        layout: mode,
        ui: {
          ...cur.ui,
          headerMode: nextHeaderMode
        }
      })
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.send(IPC.SETTINGS_UPDATED, this.settings.get())
      }
      if (this.overlayMode === 'studio') {
        this.pushStudioPayload()
      }
    }
    this.layoutViews()
    this.syncGraphicsTierToOverlay()
    this.broadcastState()
  }

  toggleFullScreen(): void {
    this.window.setFullScreen(!this.window.isFullScreen())
  }

  // ==================== Spaces & Mission Control Overview ====================
  isSpaceIsolated(spaceId: string): boolean {
    return Boolean(this.spaces.get(spaceId)?.isolated)
  }

  getSpaceThumbnails(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [sid, space] of this.spaces.entries()) {
      const activeThumb = space.activeTabId ? this.tabThumbnails.get(space.activeTabId) : undefined
      const dataUrl = activeThumb || space.thumbnailDataUrl
      if (dataUrl) {
        out[sid] = dataUrl
      }
    }
    return out
  }

  private previewPending = false

  previewTab(anchor?: import('@shared/types').TabPreviewAnchor): void {
    if (!anchor) {
      if (this.previewPending || this.overlayMode === 'tab-preview') this.hideOverlay()
      return
    }
    if (this.overlayMode !== 'hidden' && this.overlayMode !== 'tab-preview') return
    if (![anchor.x, anchor.y].every(Number.isFinite) || this.spacesOverviewOpen) return
    const tab = this.tabs.get(anchor.id)
    if (!tab || anchor.id === this.activeTabId || tab.info.spaceId !== this.activeSpaceId) return
    this.openOverlay(view => {
      this.previewPending = false
      if (this.tabs.get(anchor.id) !== tab || this.activeSpaceId !== tab.info.spaceId) return
      const [w, h] = this.window.getContentSize()
      const image = this.tabThumbnails.get(anchor.id)
      const height = image ? 234 : 66
      view.setBorderRadius(18)
      view.setBounds({ x: Math.max(6, Math.min(w - 310, Math.round(anchor.x))),
        y: Math.max(6, Math.min(h - height - 6, Math.round(anchor.y))), width: 304, height })
      this.mountOverlayTop('tab-preview', view)
      const { title, url, isHibernated, isLoading, isAudible } = tab.info
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'tab-preview', theme: this.settings.get().theme, title, image,
        host: normalizeOriginAndHost(url)?.host ?? 'Lucent',
        status: isHibernated ? '已休眠' : isLoading ? '加载中' : isAudible ? '播放中' : '已打开'
      })
    })
    this.previewPending = this.overlayMode === 'hidden'
  }

  getTabThumbnail(id: string): string | undefined {
    return this.tabThumbnails.get(id)
  }

  getTabThumbnails(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [tid, dataUrl] of this.tabThumbnails.entries()) {
      out[tid] = dataUrl
    }
    return out
  }

  private storeTabThumbnail(tabId: string, dataUrl: string): void {
    // LRU touch & bounded cap (< 0.8 MB total for 48 tabs)
    if (this.tabThumbnails.has(tabId)) {
      this.tabThumbnails.delete(tabId)
    }
    this.tabThumbnails.set(tabId, dataUrl)
    while (this.tabThumbnails.size > MAX_TAB_THUMBNAILS) {
      const oldest = this.tabThumbnails.keys().next().value
      if (!oldest) break
      this.tabThumbnails.delete(oldest)
    }
  }

  private scheduleSpaceThumbnailCapture(spaceId: string, delayMs = 600): void {
    const prev = this.thumbnailTimers.get(spaceId)
    if (prev) clearTimeout(prev)
    const timer = setTimeout(() => {
      this.thumbnailTimers.delete(spaceId)
      void this.captureSpaceThumbnail(spaceId)
    }, delayMs)
    this.thumbnailTimers.set(spaceId, timer)
  }

  async captureTabThumbnail(tabId: string): Promise<string | null> {
    const managed = this.tabs.get(tabId)
    if (!managed || managed.info.isInternal || managed.info.isHibernated) return null
    if (!managed.view || managed.view.webContents.isDestroyed()) return null
    if (tabId !== this.activeTabId || this.spacesOverviewOpen) {
      return this.tabThumbnails.get(tabId) ?? null
    }

    try {
      if (managed.info.pageCover) return this.tabThumbnails.get(tabId) ?? null
      const view = managed.view
      const url = managed.info.url
      const img = await view.webContents.capturePage()
      if (managed.view !== view || managed.info.url !== url || this.tabs.get(tabId) !== managed) return null
      if (img.isEmpty()) return this.tabThumbnails.get(tabId) ?? null
      const isSoftware = this.getEffectiveGraphicsInfo().tier === 'software'
      const resized = img.resize({
        width: isSoftware ? 360 : 520,
        quality: 'good'
      })
      const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(isSoftware ? 62 : 74).toString('base64')}`
      this.storeTabThumbnail(tabId, dataUrl)

      const space = this.spaces.get(managed.info.spaceId)
      if (space && (space.activeTabId === tabId || !space.thumbnailDataUrl)) {
        space.thumbnailDataUrl = dataUrl
        space.thumbnailRev++
        if (!this.chromeView.webContents.isDestroyed()) {
          this.chromeView.webContents.send(IPC.SPACES_THUMBNAIL_UPDATED, {
            spaceId: space.id,
            dataUrl
          })
        }
      }
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.send(IPC.TABS_THUMBNAIL_UPDATED, { tabId, dataUrl })
      }
      return dataUrl
    } catch {
      return this.tabThumbnails.get(tabId) ?? null
    }
  }

  async captureSpaceThumbnail(spaceId: string): Promise<string | null> {
    const space = this.spaces.get(spaceId)
    if (!space) return null
    const tabId =
      space.activeTabId ?? this.tabOrder.find((id) => this.tabs.get(id)?.info.spaceId === spaceId)
    if (!tabId) return null
    return this.captureTabThumbnail(tabId)
  }

  async setOverviewMode(mode: OverviewMode): Promise<void> {
    this.pendingOverview = undefined
    if (mode !== 'closed') {
      this.hideOverlay()
      const wasClosed = this.overviewMode === 'closed'
      if (wasClosed) {
        const activeSpace = this.spaces.get(this.activeSpaceId)
        if (activeSpace) activeSpace.lastActiveAt = Date.now()
        if (this.activeTabId) {
          const request = Symbol()
          this.pendingOverview = request
          await Promise.race([
            this.captureTabThumbnail(this.activeTabId),
            new Promise((r) => setTimeout(r, 100))
          ])
          if (this.disposed || request !== this.pendingOverview) return
          this.pendingOverview = undefined
        }
        this.overviewMode = mode
        this.syncAttachedPageView()
        this.broadcastState(true)
      } else if (this.overviewMode !== mode) {
        this.overviewMode = mode
        this.broadcastState(true)
      }
      if (!this.chromeView.webContents.isDestroyed()) {
        this.chromeView.webContents.focus()
      }
      return
    }

    if (this.overviewMode === 'closed') return
    this.overviewMode = 'closed'
    this.presentSelection()
    this.broadcastState(true)
  }

  async setSpacesOverview(open: boolean): Promise<void> {
    await this.setOverviewMode(open ? 'spaces' : 'closed')
  }

  handleAltSpaceCycle(): void {
    if (this.overviewMode !== 'spaces') {
      void this.setOverviewMode('spaces').then(() => {
        if (this.overviewMode === 'spaces' && !this.chromeView.webContents.isDestroyed()) {
          this.chromeView.webContents.send(IPC.SPACES_ALT_CYCLE)
        }
      })
      return
    }
    if (!this.chromeView.webContents.isDestroyed()) {
      this.chromeView.webContents.focus()
      this.chromeView.webContents.send(IPC.SPACES_ALT_CYCLE)
    }
  }

  createSpace(opts?: {
    name?: string
    url?: string
    activate?: boolean
    keepOverviewOpen?: boolean
    isolated?: boolean
    isAiTask?: boolean
  }): string {
    const sid = `space-${this.idPrefix}-${this.spaceSeq++}`
    const trimmed = opts?.name?.trim() || ''
    const isolated = Boolean(opts?.isolated)
    const isAiTask = Boolean(opts?.isAiTask)
    const space: ManagedSpace = {
      id: sid,
      name: trimmed || (isAiTask ? 'AI 任务空间' : isolated ? '独立账号空间' : 'Space'),
      customName: Boolean(trimmed || isolated || isAiTask),
      isolated,
      isAiTask,
      activeTabId: null,
      splitTabId: null,
      splitRatio: 0.5,
      lastActiveAt: Date.now(),
      needsAttention: false,
      thumbnailRev: 0
    }
    this.spaces.set(sid, space)
    this.spaceOrder.push(sid)

    if (isolated) {
      this.ensurePartitionWired(getSpacePartition(sid, true))
    }

    const initialUrl = opts?.url || this.settings.get().browser.homepage || 'lucent://newtab'
    const tabId = this.createTab(initialUrl, false, sid)
    space.activeTabId = tabId

    const activate = opts?.activate !== false
    if (activate && !opts?.keepOverviewOpen) {
      this.switchSpace(sid, true)
    } else {
      this.broadcastState(true)
    }
    return sid
  }

  switchSpace(spaceId: string, closeOverview = true): void {
    const targetSpace = this.spaces.get(spaceId)
    if (!targetSpace) return

    const prevSpace = this.spaces.get(this.activeSpaceId)
    if (prevSpace && prevSpace.id !== spaceId) {
      prevSpace.lastActiveAt = Date.now()
    }

    this.activeSpaceId = spaceId
    targetSpace.lastActiveAt = Date.now()
    targetSpace.needsAttention = false
    targetSpace.attentionLabel = undefined
    if (closeOverview) {
      this.overviewMode = 'closed'
    }

    let nextTabId = targetSpace.activeTabId
    if (!nextTabId || !this.tabs.has(nextTabId) || this.tabs.get(nextTabId)?.info.spaceId !== spaceId) {
      nextTabId = this.tabOrder.find((id) => this.tabs.get(id)?.info.spaceId === spaceId) ?? null
    }
    if (!nextTabId) {
      nextTabId = this.createTab('lucent://newtab', false, spaceId)
    }
    targetSpace.activeTabId = nextTabId

    if (closeOverview) {
      this.switchTab(nextTabId)
    } else {
      // Pre-switch underlying activeTabId & wake hibernated tab while overview exit animation plays
      const nextManaged = this.tabs.get(nextTabId)
      if (nextManaged && nextManaged.info.isHibernated && !nextManaged.info.isInternal) {
        this.wakeTab(nextTabId)
      }
      this.activeTabId = nextTabId
      if (nextManaged) nextManaged.lastActiveAt = Date.now()
      this.broadcastState(true)
    }
  }

  renameSpace(spaceId: string, name: string): void {
    const space = this.spaces.get(spaceId)
    if (!space) return
    const trimmed = name.trim().slice(0, 40)
    if (trimmed) {
      space.name = trimmed
      space.customName = true
    } else {
      space.name = 'Space'
      space.customName = false
    }
    this.broadcastState(true)
  }

  closeSpace(spaceId: string): void {
    if (!this.spaces.has(spaceId)) return
    this.clearAgentControl(spaceId)
    this.agentStoppedSpaces.delete(spaceId)
    const timer = this.thumbnailTimers.get(spaceId)
    if (timer) {
      clearTimeout(timer)
      this.thumbnailTimers.delete(spaceId)
    }

    const memberIds = this.tabOrder.filter((id) => this.tabs.get(id)?.info.spaceId === spaceId)

    // Always preserve at least one Space
    if (this.spaceOrder.length <= 1) {
      for (const id of memberIds) {
        const m = this.tabs.get(id)
        if (m) this.destroyPageView(m)
        this.tabs.delete(id)
        const idx = this.tabOrder.indexOf(id)
        if (idx !== -1) this.tabOrder.splice(idx, 1)
      }
      const only = this.spaces.get(spaceId)!
      only.name = 'Space'
      only.customName = false
      only.needsAttention = false
      only.attentionLabel = undefined
      only.thumbnailDataUrl = undefined
      only.thumbnailRev++
      only.activeTabId = null
      const freshTab = this.createTab('lucent://newtab', !this.spacesOverviewOpen, spaceId)
      only.activeTabId = freshTab
      this.activeTabId = freshTab
      this.pruneEmptyGroups()
      this.broadcastState(true)
      return
    }

    const sIdx = this.spaceOrder.indexOf(spaceId)
    for (const id of memberIds) {
      const m = this.tabs.get(id)
      if (m) this.destroyPageView(m)
      this.tabs.delete(id)
      const idx = this.tabOrder.indexOf(id)
      if (idx !== -1) this.tabOrder.splice(idx, 1)
    }
    this.spaces.delete(spaceId)
    if (sIdx !== -1) this.spaceOrder.splice(sIdx, 1)
    this.pruneEmptyGroups()

    if (this.activeSpaceId === spaceId) {
      const fallbackSpaceId = this.spaceOrder[Math.min(sIdx, this.spaceOrder.length - 1)]
      this.switchSpace(fallbackSpaceId, !this.spacesOverviewOpen)
      return
    }
    this.broadcastState(true)
  }

  hibernateSpace(spaceId: string): number {
    const memberIds = this.tabOrder.filter((id) => this.tabs.get(id)?.info.spaceId === spaceId)
    const count = this.sleepBatch(memberIds, this.spacesOverviewOpen)
    if (count > 0) {
      this.broadcastState(true)
      this.sendToast(`已休眠该空间的 ${count} 个网页并保留预览图`, 'success')
    }
    return count
  }

  setSpaceAttention(spaceId: string, needsAttention: boolean, label = '需要你处理'): void {
    const space = this.spaces.get(spaceId)
    if (!space) return
    space.needsAttention = needsAttention
    space.attentionLabel = needsAttention ? label : undefined
    this.broadcastState(true)
  }

  // ==================== Tab Deck Batch Operations ====================
  batchCloseTabs(tabIds: string[]): number {
    let closed = 0
    for (const id of tabIds) {
      if (this.tabs.has(id)) {
        this.closeTab(id)
        closed++
      }
    }
    if (closed > 0) {
      this.sendToast(`已批量关闭 ${closed} 个标签页`, 'info')
    }
    return closed
  }

  batchHibernateTabs(tabIds: string[]): number {
    const count = this.sleepBatch(tabIds, this.spacesOverviewOpen)
    if (count > 0) {
      this.broadcastState(true)
      this.sendToast(`已批量休眠 ${count} 个标签页并保留预览图`, 'success')
    }
    return count
  }

  batchGroupTabs(
    tabIds: string[],
    opts?: { groupId?: string; newGroupName?: string; color?: TabGroupColorId }
  ): string | null {
    const validIds = tabIds.filter((id) => this.tabs.has(id))
    if (validIds.length === 0) return null

    let targetGroupId = opts?.groupId && this.tabGroups.has(opts.groupId) ? opts.groupId : null
    if (!targetGroupId) {
      const gid = `grp-${this.idPrefix}-${this.groupSeq++}`
      const firstTab = this.tabs.get(validIds[0])
      const fallbackName =
        firstTab && !firstTab.info.isInternal
          ? friendlyDomainGroupName(firstTab.info.url)
          : `分组 ${this.tabGroupOrder.length + 1}`
      this.tabGroups.set(gid, {
        id: gid,
        name: opts?.newGroupName?.trim().slice(0, 24) || fallbackName,
        color: opts?.color ?? this.pickNextGroupColor(),
        collapsed: false
      })
      this.tabGroupOrder.push(gid)
      targetGroupId = gid
    }

    for (const id of validIds) {
      const m = this.tabs.get(id)
      if (m) {
        m.info.isPinned = false
        m.info.groupId = targetGroupId
      }
    }

    this.pruneEmptyGroups()
    this.normalizeTabOrder()
    this.broadcastState(true)
    const grpName = this.tabGroups.get(targetGroupId)?.name ?? '分组'
    this.sendToast(`已将 ${validIds.length} 个标签移入分组「${grpName}」`, 'success')
    return targetGroupId
  }

  batchMoveTabsToSpace(tabIds: string[], targetSpaceId: string): number {
    const targetSpace = this.spaces.get(targetSpaceId)
    if (!targetSpace) return 0
    const affectedSourceSpaces = new Set<string>()
    let moved = 0

    for (const id of tabIds) {
      const m = this.tabs.get(id)
      if (!m || m.info.spaceId === targetSpaceId) continue
      affectedSourceSpaces.add(m.info.spaceId)
      removePane(this.spaces.get(m.info.spaceId), id)
      m.info.spaceId = targetSpaceId
      m.info.groupId = undefined
      if (targetSpaceId !== this.activeSpaceId) targetSpace.activeTabId = id
      moved++
    }

    if (moved === 0) return 0

    for (const sid of affectedSourceSpaces) {
      const remaining = this.tabOrder.filter((id) => this.tabs.get(id)?.info.spaceId === sid)
      const srcSpace = this.spaces.get(sid)
      if (remaining.length === 0) {
        const freshId = this.createTab('lucent://newtab', false, sid)
        if (srcSpace) srcSpace.activeTabId = freshId
        if (sid === this.activeSpaceId) this.activeTabId = freshId
      } else if (srcSpace && (!srcSpace.activeTabId || !remaining.includes(srcSpace.activeTabId))) {
        srcSpace.activeTabId = remaining[0]
        if (sid === this.activeSpaceId) this.activeTabId = remaining[0]
      }
    }

    this.pruneEmptyGroups()
    this.normalizeTabOrder()
    if (targetSpace.activeTabId) {
      const selected = this.tabs.get(targetSpace.activeTabId)
      if (selected) selectPane(targetSpace, selected.info.id, selected.info.isInternal)
    }
    if (affectedSourceSpaces.has(this.activeSpaceId)) this.presentSelection()
    this.broadcastState(true)
    this.sendToast(`已将 ${moved} 个标签移动至空间「${targetSpace.name}」`, 'success')
    return moved
  }

  // ==================== Session Persistence & Workspace Templates ====================
  deviceSession(): PersistedSession {
    const sessions = this.windows().filter(m => !m.isIncognito).map(m => m.buildPersistedSession())
    if (!sessions.length) throw new Error('没有可持久化的普通窗口')
    return {
      ...sessions[0],
      spaces: sessions.flatMap(s => s.spaces),
      tabs: sessions.flatMap(s => s.tabs),
      tabGroups: sessions.flatMap(s => s.tabGroups)
    }
  }

  buildPersistedSession(): PersistedSession {
    return sessionSnapshot(this.windowModel(), Date.now())
  }

  restoreFromPersistedSession(snap: PersistedSession): void {
    this.closePeek()
    for (const m of this.tabs.values()) {
      this.destroyPageView(m)
    }
    this.tabs.clear()
    this.tabOrder = []
    this.tabGroups.clear()
    this.tabGroupOrder = []
    this.spaces.clear()
    this.spaceOrder = []
    this.tabThumbnails.clear()

    let maxSpaceNum = this.spaceSeq
    let maxGroupNum = this.groupSeq
    let maxTabNum = this.tabSeq

    for (const ps of snap.spaces) {
      const m = ps.id.match(/(\d+)$/)
      if (m) maxSpaceNum = Math.max(maxSpaceNum, Number(m[1]) + 1)
      this.spaces.set(ps.id, {
        id: ps.id,
        name: ps.name || 'Space',
        customName: Boolean(ps.customName),
        isolated: Boolean(ps.isolated),
        activeTabId: ps.activeTabId ?? null,
        splitTabId: ps.splitTabId ?? null,
        splitRatio: typeof ps.splitRatio === 'number' ? ps.splitRatio : 0.5,
        lastActiveAt: ps.lastActiveAt || Date.now(),
        needsAttention: false,
        thumbnailRev: 0
      })
      this.spaceOrder.push(ps.id)
      if (ps.isolated) this.ensurePartitionWired(getSpacePartition(ps.id, true))
    }

    if (this.spaceOrder.length === 0) {
      const sid = `space-${this.idPrefix}-${maxSpaceNum++}`
      this.spaces.set(sid, {
        id: sid,
        name: 'Space',
        customName: false,
        isolated: false,
        activeTabId: null,
        splitTabId: null,
        splitRatio: 0.5,
        lastActiveAt: Date.now(),
        needsAttention: false,
        thumbnailRev: 0
      })
      this.spaceOrder.push(sid)
    }

    for (const pg of snap.tabGroups ?? []) {
      const m = pg.id.match(/(\d+)$/)
      if (m) maxGroupNum = Math.max(maxGroupNum, Number(m[1]) + 1)
      this.tabGroups.set(pg.id, { ...pg })
      this.tabGroupOrder.push(pg.id)
    }

    this.activeSpaceId = this.spaces.has(snap.activeSpaceId)
      ? snap.activeSpaceId
      : this.spaceOrder[0]
    restoreSelections(this.spaces, snap.tabs, this.activeSpaceId, snap.activeTabId)
    const activeSpace = this.spaces.get(this.activeSpaceId)
    const desiredActiveTabId = activeSpace?.activeTabId ?? null
    const desiredSplitId = activeSpace?.splitTabId ?? null

    for (const pt of snap.tabs) {
      const m = pt.id.match(/(\d+)$/)
      if (m) maxTabNum = Math.max(maxTabNum, Number(m[1]) + 1)
      const spaceId = this.spaces.has(pt.spaceId) ? pt.spaceId : this.activeSpaceId
      const internal = isInternalUrl(pt.url)
      const shouldWakeNow =
        !internal && (pt.id === desiredActiveTabId || pt.id === desiredSplitId)

      const info: TabInfo = {
        id: pt.id,
        spaceId,
        url: pt.url,
        title: pt.title || (internal ? getInternalTitle(pt.url) : pt.url),
        favicon: pt.favicon,
        groupId: pt.groupId && this.tabGroups.has(pt.groupId) ? pt.groupId : undefined,
        isLoading: shouldWakeNow,
        canGoBack: false,
        canGoForward: false,
        isInternal: internal,
        // Hibernated Instant Restore: background tabs wake at 0 MB RAM until clicked!
        isHibernated: !internal && !shouldWakeNow,
        isPinned: Boolean(pt.isPinned),
        isMuted: false,
        isAudible: false,
        zoomFactor: pt.zoomFactor || 1,
        xRayEnabled: false,
        xRayCount: 0,
        blockedCount: 0
      }

      const managed: ManagedTab = {
        info,
        view: null,
        lastActiveAt: pt.lastActiveAt || Date.now()
      }
      this.tabs.set(pt.id, managed)
      this.tabOrder.push(pt.id)
      if (shouldWakeNow) {
        this.attachPageViewForTab(managed, pt.url)
      }
    }

    this.spaceSeq = maxSpaceNum
    this.groupSeq = maxGroupNum
    this.tabSeq = maxTabNum
    this.activeTabId = desiredActiveTabId
    this.pendingOverview = undefined
    this.overviewMode = 'closed'

    if (!this.activeTabId || !this.tabs.has(this.activeTabId)) {
      this.createTab(this.settings.get().browser.homepage || 'lucent://newtab', true)
      return
    }
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
  }

  /**
   * Imports a synced session slice (from another device handoff or cloud pull) cleanly:
   * - mode='new-spaces' (default): creates fresh local Space(s) & remapped TabGroups/Tabs without touching current spaces.
   *   When silent=true, keeps current activeSpaceId/activeTabId untouched and hibernates all imported web tabs (0 MB RAM spike!).
   * - mode='merge-current': appends remapped TabGroups & Tabs into the current active Space.
   * - mode='replace': replaces the full browser session via restoreFromPersistedSession.
   */
  importSyncedSession(
    snap: PersistedSession,
    opts: {
      mode?: 'new-spaces' | 'merge-current' | 'replace'
      silent?: boolean
      sourceDeviceName?: string
      label?: string
    } = {}
  ): { createdSpaceIds: string[]; spaceCount: number; groupCount: number; tabCount: number } {
    const mode = opts.mode ?? 'new-spaces'
    const silent = opts.silent !== false
    const safeTabs = (snap.tabs ?? []).filter((t) => {
      if (!t?.url) return false
      return /^https?:\/\//i.test(t.url) || /^lucent:\/\//i.test(t.url)
    })
    if (safeTabs.length === 0) {
      return { createdSpaceIds: [], spaceCount: 0, groupCount: 0, tabCount: 0 }
    }

    if (mode === 'replace') {
      this.restoreFromPersistedSession({ ...snap, tabs: safeTabs })
      return {
        createdSpaceIds: this.spaceOrder.slice(),
        spaceCount: this.spaceOrder.length,
        groupCount: (snap.tabGroups ?? []).length,
        tabCount: safeTabs.length
      }
    }

    const shortDev = (opts.sourceDeviceName || '远端设备').replace(/\s*\([^)]+\)\s*$/, '').trim().slice(0, 18) || '远端设备'

    // Remap TabGroups (only groups actually referenced by imported tabs)
    const referencedGroupIds = new Set(safeTabs.map((t) => t.groupId).filter((g): g is string => Boolean(g)))
    const groupIdMap = new Map<string, string>()
    let importedGroups = 0
    for (const pg of snap.tabGroups ?? []) {
      if (!referencedGroupIds.has(pg.id)) continue
      const newGid = `group-${this.idPrefix}-${this.groupSeq++}`
      groupIdMap.set(pg.id, newGid)
      this.tabGroups.set(newGid, {
        id: newGid,
        name: pg.name || '同步分组',
        color: pg.color || 'blue',
        collapsed: Boolean(pg.collapsed)
      })
      this.tabGroupOrder.push(newGid)
      importedGroups += 1
    }

    const createdSpaceIds: string[] = []
    const spaceIdMap = new Map<string, string>()
    const tabIdMap = new Map<string, string>()

    if (mode === 'merge-current') {
      const targetSpaceId = this.activeSpaceId
      for (const ps of snap.spaces ?? []) {
        spaceIdMap.set(ps.id, targetSpaceId)
      }
      let firstTabId: string | null = null
      for (const pt of safeTabs) {
        const newTid = `tab-${this.idPrefix}-${this.tabSeq++}`
        tabIdMap.set(pt.id, newTid)
        if (!firstTabId) firstTabId = newTid
        const internal = isInternalUrl(pt.url)
        const managed: ManagedTab = {
          info: {
            id: newTid,
            spaceId: targetSpaceId,
            url: pt.url,
            title: pt.title || (internal ? getInternalTitle(pt.url) : pt.url),
            favicon: pt.favicon,
            groupId: pt.groupId ? groupIdMap.get(pt.groupId) : undefined,
            isLoading: false,
            canGoBack: false,
            canGoForward: false,
            isInternal: internal,
            isHibernated: !internal,
            isPinned: Boolean(pt.isPinned),
            isMuted: false,
            isAudible: false,
            zoomFactor: pt.zoomFactor || 1,
            xRayEnabled: false,
            xRayCount: 0,
            blockedCount: 0
          },
          view: null,
          lastActiveAt: pt.lastActiveAt || Date.now()
        }
        this.tabs.set(newTid, managed)
        this.tabOrder.push(newTid)
      }
      if (!silent && firstTabId) {
        this.switchTab(firstTabId)
      } else {
        this.broadcastState(true)
      }
      return {
        createdSpaceIds: [],
        spaceCount: 0,
        groupCount: importedGroups,
        tabCount: safeTabs.length
      }
    }

    // mode === 'new-spaces': group tabs by incoming spaceId and create 1 new Space per non-empty incoming Space
    const tabsByOldSpace = new Map<string, PersistedTab[]>()
    for (const pt of safeTabs) {
      const key = pt.spaceId || snap.spaces?.[0]?.id || 'default'
      const list = tabsByOldSpace.get(key)
      if (list) list.push(pt)
      else tabsByOldSpace.set(key, [pt])
    }

    const incomingSpaces = (snap.spaces ?? []).filter((s) => tabsByOldSpace.has(s.id))
    const effectiveSpaces: PersistedSpace[] =
      incomingSpaces.length > 0
        ? incomingSpaces
        : [
            {
              id: Array.from(tabsByOldSpace.keys())[0] || 'default',
              name: opts.label || `来自 ${shortDev}`,
              customName: true,
              isolated: false,
              activeTabId: null,
              splitTabId: null,
              splitRatio: 0.5,
              lastActiveAt: Date.now()
            }
          ]

    for (const ps of effectiveSpaces) {
      const newSid = `space-${this.idPrefix}-${this.spaceSeq++}`
      spaceIdMap.set(ps.id, newSid)
      createdSpaceIds.push(newSid)
      const isGenericName = !ps.customName && (!ps.name || ps.name === 'Space' || ps.name === '默认空间')
      const displayName = isGenericName
        ? opts.label && effectiveSpaces.length === 1
          ? `${opts.label} · ${shortDev}`
          : `来自 ${shortDev}`
        : `${ps.name} · ${shortDev}`

      this.spaces.set(newSid, {
        id: newSid,
        name: displayName.slice(0, 36),
        customName: true,
        isolated: Boolean(ps.isolated),
        activeTabId: null,
        splitTabId: null,
        splitRatio: typeof ps.splitRatio === 'number' ? ps.splitRatio : 0.5,
        lastActiveAt: Date.now(),
        needsAttention: false,
        thumbnailRev: 0
      })
      this.spaceOrder.push(newSid)
      if (ps.isolated) this.ensurePartitionWired(getSpacePartition(newSid, true))
    }

    const fallbackSid = createdSpaceIds[0]
    for (const pt of safeTabs) {
      const targetSid = spaceIdMap.get(pt.spaceId) ?? fallbackSid
      const newTid = `tab-${this.idPrefix}-${this.tabSeq++}`
      tabIdMap.set(pt.id, newTid)
      const internal = isInternalUrl(pt.url)
      const managed: ManagedTab = {
        info: {
          id: newTid,
          spaceId: targetSid,
          url: pt.url,
          title: pt.title || (internal ? getInternalTitle(pt.url) : pt.url),
          favicon: pt.favicon,
          groupId: pt.groupId ? groupIdMap.get(pt.groupId) : undefined,
          isLoading: false,
          canGoBack: false,
          canGoForward: false,
          isInternal: internal,
          // Always start hibernated so 80+ synced tabs open silently at 0 MB RAM until clicked!
          isHibernated: !internal,
          isPinned: Boolean(pt.isPinned),
          isMuted: false,
          isAudible: false,
          zoomFactor: pt.zoomFactor || 1,
          xRayEnabled: false,
          xRayCount: 0,
          blockedCount: 0
        },
        view: null,
        lastActiveAt: pt.lastActiveAt || Date.now()
      }
      this.tabs.set(newTid, managed)
      this.tabOrder.push(newTid)
    }

    // Wire each newly created space's activeTabId & splitTabId using remapped IDs
    for (const ps of effectiveSpaces) {
      const newSid = spaceIdMap.get(ps.id)
      const space = newSid ? this.spaces.get(newSid) : undefined
      if (!space) continue
      const mappedActive = ps.activeTabId ? tabIdMap.get(ps.activeTabId) ?? null : null
      const mappedSplit = ps.splitTabId ? tabIdMap.get(ps.splitTabId) ?? null : null
      const firstInSpace = this.tabOrder.find((tid) => this.tabs.get(tid)?.info.spaceId === newSid) ?? null
      space.activeTabId = mappedActive && this.tabs.get(mappedActive)?.info.spaceId === newSid
        ? mappedActive : firstInSpace
      const partner = mappedSplit ? this.tabs.get(mappedSplit)?.info : undefined
      if (partner && partner.spaceId === newSid && !partner.isInternal && space.activeTabId &&
          partner.id !== space.activeTabId && !this.tabs.get(space.activeTabId)?.info.isInternal) {
        splitColumns(space, space.activeTabId, partner.id)
      }
    }

    if (!silent && createdSpaceIds[0]) {
      this.switchSpace(createdSpaceIds[0])
    } else {
      this.broadcastState(true)
    }

    return {
      createdSpaceIds,
      spaceCount: createdSpaceIds.length,
      groupCount: importedGroups,
      tabCount: safeTabs.length
    }
  }

  listSessionTemplates(): SessionTemplateSummary[] {
    return this.sessions.listTemplates()
  }

  saveSessionTemplate(name: string): SessionTemplateSummary {
    const tpl = this.sessions.saveTemplate(name, this.buildPersistedSession())
    this.sendToast(`已保存工作模板「${tpl.name}」(${tpl.spaceCount} 空间 · ${tpl.tabCount} 页)`, 'success')
    return tpl
  }

  applySessionTemplate(id: string): boolean {
    const tpl = this.sessions.getTemplate(id)
    if (!tpl) return false
    this.restoreFromPersistedSession(tpl.snapshot)
    this.sendToast(`已恢复工作模板「${tpl.name}」（后台标签已自动休眠省内存）`, 'success')
    return true
  }

  deleteSessionTemplate(id: string): SessionTemplateSummary[] {
    return this.sessions.deleteTemplate(id)
  }

  toggleAdBlockForSite(host: string): { enabled: boolean; allowlisted: boolean } {
    const clean = host.toLowerCase().replace(/^www\./, '').trim()
    const cur = this.settings.get()
    const list = new Set((cur.browser.adBlockAllowlist ?? []).map((h) => h.toLowerCase().replace(/^www\./, '')))
    let allowlisted = false
    if (clean) {
      if (list.has(clean)) {
        list.delete(clean)
        allowlisted = false
      } else {
        list.add(clean)
        allowlisted = true
      }
      this.settings.save({
        ...cur,
        browser: { ...cur.browser, adBlockAllowlist: [...list] }
      })
      this.broadcastSettings()
      this.sendToast(
        allowlisted ? `已为 ${clean} 暂停广告拦截（刷新生效）` : `已为 ${clean} 恢复广告拦截`,
        'info'
      )
    }
    return { enabled: cur.browser.adBlockEnabled !== false, allowlisted }
  }

  // ==================== Native Split View ====================
  setSplitView(opts: { tabId?: string | null; url?: string; ratio?: number }): void {
    const space = this.spaces.get(this.activeSpaceId)
    if (!space) return

    if (typeof opts.ratio === 'number' && Number.isFinite(opts.ratio)) {
      space.splitRatio = Math.max(0.28, Math.min(0.72, opts.ratio))
      if (space.tileLayout?.mode === '2-col') space.tileLayout.ratioX = space.splitRatio
      this.layoutViews()
      this.broadcastState()
      return
    }

    if (opts.tabId === null) {
      this.closeSplitView()
      return
    }

    let partnerId: string | null = null
    if (opts.url) {
      partnerId = this.createTab(opts.url, false, this.activeSpaceId)
    } else if (opts.tabId) {
      const info = this.tabs.get(opts.tabId)?.info
      if (!info || info.spaceId !== this.activeSpaceId || info.isInternal || info.id === this.activeTabId) return
      partnerId = opts.tabId
    } else {
      // Auto-pick another external web tab in this Space, or spawn search engine homepage side-by-side
      const candidate = this.tabOrder.find((id) => {
        if (id === this.activeTabId) return false
        const m = this.tabs.get(id)
        return Boolean(m && m.info.spaceId === this.activeSpaceId && !m.info.isInternal)
      })
      if (candidate) {
        partnerId = candidate
      } else {
        const defaultUrl =
          this.settings.get().searchEngine === 'google'
            ? 'https://www.google.com/'
            : this.settings.get().searchEngine === 'baidu'
              ? 'https://www.baidu.com/'
              : 'https://www.bing.com/'
        partnerId = this.createTab(defaultUrl, false, this.activeSpaceId)
      }
    }

    if (!partnerId) return
    const partner = this.tabs.get(partnerId)
    if (partner && partner.info.isHibernated && !partner.info.isInternal) {
      this.wakeTab(partnerId)
    }

    if (!this.activeTabId) return
    splitColumns(space, this.activeTabId, partnerId)
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
    this.sendToast('已开启同屏双栏分屏（拖动中间玻璃条可调比例）', 'success')
  }

  swapSplitView(): void {
    const space = this.spaces.get(this.activeSpaceId)
    if (!space || !space.splitTabId || !this.activeTabId) return
    const prevActive = this.activeTabId
    const prevSplit = space.splitTabId
    this.activeTabId = prevSplit
    space.activeTabId = prevSplit
    splitColumns(space, prevSplit, prevActive)
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
  }

  closeSplitView(): void {
    const space = this.spaces.get(this.activeSpaceId)
    if (!space || !space.splitTabId) return
    applyLayout(space)
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
  }

  // ==================== Shift-Click Peek Floating Preview ====================
  openPeek(url: string): void {
    if (!url || !/^https?:\/\//i.test(url)) return
    this.closePeek()
    this.hideOverlay()

    const space = this.spaces.get(this.activeSpaceId)
    const partition = getSpacePartition(this.activeSpaceId, Boolean(space?.isolated))
    this.ensurePartitionWired(partition)

    const view = new WebContentsView({
      webPreferences: {
        partition,
        preload: join(__dirname, '../preload/page-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    })
    view.setBackgroundColor('#ffffff')
    view.setBorderRadius(16)
    this.peekView = view
    this.peekUrl = url
    this.peekTitle = url
    this.peekLoading = true

    const wc = view.webContents
    wc.on('did-start-loading', () => {
      this.peekLoading = true
      this.broadcastState()
    })
    wc.on('did-stop-loading', () => {
      this.peekLoading = false
      this.peekUrl = wc.getURL() || this.peekUrl
      this.peekTitle = wc.getTitle() || this.peekUrl || ''
      this.broadcastState()
    })
    wc.on('page-title-updated', (_e, title) => {
      this.peekTitle = title || this.peekUrl || ''
      this.broadcastState()
    })
    wc.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        this.closePeek()
      }
    })
    wc.setWindowOpenHandler(({ url: nextUrl }) => {
      if (nextUrl && /^https?:\/\//i.test(nextUrl)) {
        void wc.loadURL(nextUrl).catch(() => {})
      }
      return { action: 'deny' }
    })

    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
    void wc.loadURL(url).catch(() => {})
  }

  closePeek(): void {
    if (!this.peekView && !this.peekUrl) return
    const view = this.peekView
    this.peekView = null
    this.peekUrl = null
    this.peekTitle = ''
    this.peekLoading = false
    if (view) {
      try {
        this.window.contentView.removeChildView(view)
      } catch {
        // Ignore
      }
      if (!view.webContents.isDestroyed()) {
        view.webContents.close()
      }
    }
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
  }

  promotePeekToTab(): void {
    const url = this.peekUrl
    this.closePeek()
    if (url) {
      this.createTab(url, true)
    }
  }

  reloadPeek(): void {
    if (this.peekView && !this.peekView.webContents.isDestroyed()) {
      this.peekView.webContents.reload()
    }
  }

  // ==================== Immersive Reader, Bilingual Translate & Mouse Gestures ====================
  async toggleReaderMode(tabId?: string): Promise<boolean> {
    const id = tabId ?? this.activeTabId
    if (!id) return false
    const managed = this.tabs.get(id)
    const wc = this.getTabWebContents(id)
    if (!managed || !wc || managed.info.isInternal) return false
    const active = await toggleImmersiveReader(id, wc)
    managed.info.readerActive = active
    this.broadcastState(true)
    this.sendToast(active ? '已进入护眼沉浸阅读模式' : '已退出阅读模式', 'info')
    return active
  }

  async toggleBilingualTranslate(
    tabId?: string,
    opts?: { forceRefresh?: boolean }
  ): Promise<{ active: boolean; translatedCount?: number; cachedCount?: number; message?: string }> {
    const id = tabId ?? this.activeTabId
    if (!id) return { active: false, message: '请先打开一个网页' }
    const managed = this.tabs.get(id)
    const wc = this.getTabWebContents(id)
    if (!managed || !wc || managed.info.isInternal) {
      return { active: false, message: '内置页面不支持翻译' }
    }
    const res = await toggleBilingualTranslate(wc, this.settings.get(), {
      forceRefresh: Boolean(opts?.forceRefresh),
      onStartTranslating: () => {
        this.sendToast(
          opts?.forceRefresh ? '正在强制重新双语翻译...' : '正在进行双语对照翻译...',
          'info'
        )
      }
    })
    managed.info.translateActive = res.active
    this.broadcastState(true)
    if (res.message) {
      this.sendToast(res.message, res.active ? 'success' : 'info')
    }
    return res
  }

  getMemoryRecall(tabId?: string): import('@shared/types').MemoryRecallMatch[] {
    const id = tabId ?? this.activeTabId
    if (!id) return []
    return this.memoryRecallByTab.get(id) ?? []
  }

  // ==================== Ultimate Power Suite Helpers (v1.2.0) ====================
  setChromeModal(open: boolean): void {
    if (this.chromeModalOpen === open) return
    this.chromeModalOpen = open
    this.syncAttachedPageView()
    this.layoutViews()
  }

  setDropShelfOpen(open: boolean): void {
    if (this.dropShelfOpen === open) return
    this.dropShelfOpen = open
    this.layoutViews()
  }

  async setSpaceProxy(spaceId: string, cfg: SpaceProxyConfig): Promise<void> {
    const space = this.spaces.get(spaceId || this.activeSpaceId)
    if (!space) return
    space.proxyConfig = cfg.mode === 'inherit' ? undefined : { ...cfg }
    const part =
      cfg.mode === 'inherit'
        ? getSpacePartition(space.id, space.isolated)
        : `persist:lucent-space-proxy-${space.id.replace(/[^a-zA-Z0-9_-]/g, '')}`
    this.ensurePartitionWired(part)
    await applySpaceProxyOverride(part, cfg)
    this.sendToast(
      cfg.mode === 'inherit'
        ? `空间「${space.name}」已恢复继承全局代理`
        : cfg.mode === 'direct'
          ? `空间「${space.name}」已切换为独立直连（新开标签生效）`
          : `空间「${space.name}」已启用独立代理 ${cfg.proxyRules || ''}`,
      'success'
    )
    this.broadcastState(true)
  }

  openContainerTab(containerId: string, url?: string): string {
    const container = this.containers.getById(containerId)
    const targetUrl =
      url?.trim() ||
      (this.activeTabId && !this.tabs.get(this.activeTabId)?.info.isInternal
        ? this.tabs.get(this.activeTabId)!.info.url
        : 'https://github.com')
    const id = this.createTab(targetUrl, true, this.activeSpaceId, container ?? undefined)
    if (container) {
      this.sendToast(`已在多账号容器「${container.icon} ${container.name}」打开隔离标签`, 'success')
    }
    return id
  }

  setTileLayout(opts: {
    mode: TileLayoutMode
    tabIds?: string[]
    ratioX?: number
    ratioY?: number
  }): void {
    const space = this.spaces.get(this.activeSpaceId)
    if (!space) return

    if (opts.mode === 'single') {
      applyLayout(space)
      this.syncAttachedPageView()
      this.layoutViews()
      this.broadcastState(true)
      return
    }

    const needed = opts.mode === '4-grid' ? 4 : opts.mode === '3-left' ? 3 : 2
    const candidateIds: string[] = []
    const pushUnique = (tid?: string | null): void => {
      if (!tid || candidateIds.includes(tid)) return
      const t = this.tabs.get(tid)
      if (!t || t.info.spaceId !== this.activeSpaceId || t.info.isInternal) return
      candidateIds.push(tid)
    }

    for (const tid of opts.tabIds ?? []) pushUnique(tid)
    pushUnique(this.activeTabId)
    for (const tid of this.tabOrder) {
      if (candidateIds.length >= needed) break
      pushUnique(tid)
    }

    for (const tid of candidateIds) {
      const m = this.tabs.get(tid)
      if (m && (m.info.isHibernated || !m.view)) {
        this.wakeTab(tid)
      }
    }

    const ratioX = Math.max(0.25, Math.min(0.75, opts.ratioX ?? space.tileLayout?.ratioX ?? 0.5))
    const ratioY = Math.max(0.25, Math.min(0.75, opts.ratioY ?? space.tileLayout?.ratioY ?? 0.5))
    if (candidateIds.length < needed) return
    applyLayout(space, { mode: opts.mode, tabIds: candidateIds.slice(0, needed), ratioX, ratioY })
    if (candidateIds[0]) {
      this.activeTabId = candidateIds[0]
      space.activeTabId = candidateIds[0]
    }
    this.syncAttachedPageView()
    this.layoutViews()
    this.broadcastState(true)
  }

  handlePagePrivacyShieldHit(wc: WebContents, kind: 'cookie' | 'tracker'): void {
    const tabId = this.findTabIdByWebContents(wc)
    if (!tabId) return
    const m = this.tabs.get(tabId)
    if (!m) return
    if (kind === 'cookie') {
      m.info.cookiesDismissed = (m.info.cookiesDismissed ?? 0) + 1
    }
    this.broadcastState()
  }

  pushPrivacyShieldConfig(wc: WebContents): void {
    if (wc.isDestroyed()) return
    const cfg = this.privacyShield.get()
    const url = wc.getURL()
    const host = extractHostSafe(url)
    const disabled = host ? this.privacyShield.isDisabledForHost(host) : false
    try {
      wc.send(IPC.PAGE_PRIVACY_SHIELD_CONFIG, {
        canvasFingerprintNoise: !disabled && cfg.canvasFingerprintNoise,
        autoDismissCookies: !disabled && cfg.autoDismissCookies,
        blockWebRtcLeak: !disabled && cfg.blockWebRtcLeak
      })
    } catch {
      // Ignore
    }
  }

  handleMouseGesture(wc: WebContents, action: MouseGestureAction): void {
    if (this.settings.get().browser.mouseGesturesEnabled === false) return
    const tabId = this.findTabIdByWebContents(wc)
    if (!tabId) return
    switch (action) {
      case 'back':
        this.goBack(tabId)
        break
      case 'forward':
        this.goForward(tabId)
        break
      case 'new-tab':
        this.createTab('lucent://newtab', true)
        break
      case 'close-tab':
        this.closeTab(tabId)
        break
      case 'reload':
        this.reload(tabId)
        break
      case 'scroll-top':
        if (!wc.isDestroyed()) {
          void wc.executeJavaScript('window.scrollTo({ top: 0, behavior: "smooth" })').catch(() => {})
        }
        break
    }
  }

  private openLinkFromTab(tabId: string, url: string, activate = true): void {
    const source = this.tabs.get(tabId)?.info
    if (!source || !this.spaces.has(source.spaceId)) return

    const index = this.tabOrder.indexOf(tabId)
    if (index === -1) return
    // A regular child tab must not split the pinned prefix.
    let insertAt = index + 1
    while (insertAt < this.tabOrder.length && this.tabs.get(this.tabOrder[insertAt])?.info.isPinned) {
      insertAt++
    }
    const groupId = source.groupId && this.tabGroups.has(source.groupId) ? source.groupId : undefined
    const shouldActivate = activate && source.spaceId === this.activeSpaceId
    const childId = this.createTab(url, shouldActivate, source.spaceId, undefined, { insertAt, groupId })
    const parent = this.getTabWebContents(tabId)
    if (parent && this.getAgentControlState(source.spaceId)?.mode === 'agent-controlling') {
      this.agentDownloads.inherit(parent, this.getTabWebContents(childId))
    }
  }

  createTab(
    initialUrl = 'lucent://newtab',
    activate = true,
    targetSpaceId?: string,
    container?: import('@shared/types').AccountContainer,
    placement?: { insertAt: number; groupId?: string }
  ): string {
    const id = `tab-${this.idPrefix}-${this.tabSeq++}`
    const spaceId =
      targetSpaceId && this.spaces.has(targetSpaceId) ? targetSpaceId : this.activeSpaceId
    const internal = isInternalUrl(initialUrl)
    const defaultZoom = this.settings.get().browser.defaultZoom || 1

    const info: TabInfo = {
      id,
      spaceId,
      groupId: placement?.groupId,
      url: initialUrl,
      title: internal ? getInternalTitle(initialUrl) : initialUrl,
      isLoading: !internal,
      canGoBack: false,
      canGoForward: false,
      isInternal: internal,
      isHibernated: false,
      isPinned: false,
      isMuted: false,
      isAudible: false,
      zoomFactor: defaultZoom,
      xRayEnabled: false,
      xRayCount: 0,
      containerId: container?.id,
      containerName: container?.name,
      containerColor: container?.color
    }

    const managed: ManagedTab = { info, view: null, lastActiveAt: Date.now() }
    this.tabs.set(id, managed)
    this.tabOrder.splice(placement?.insertAt ?? this.tabOrder.length, 0, id)

    const space = this.spaces.get(spaceId)
    if (space) {
      space.lastActiveAt = Date.now()
      if (!space.activeTabId || activate) {
        space.activeTabId = id
      }
    }

    if (!internal) {
      this.attachPageViewForTab(managed, initialUrl)
    }

    if (spaceId === this.activeSpaceId && (activate || !this.activeTabId)) {
      this.switchTab(id)
    } else {
      this.broadcastState(true)
    }

    if (!internal) {
      // Enforce LRU active-tab cap immediately so opening 10+ tabs stays lean
      this.enforceMemoryLimits()
    }
    return id
  }

  // ==================== Smart Multi-Tab Hibernation & OS Memory Telemetry ====================
  private reclaimIdleTasks(): void {
    const now = Date.now()
    const idle: string[] = []
    for (const [id, tab] of this.tabs) {
      if (!this.isAiTaskSpace(tab.info.spaceId) || tab.info.spaceId === this.activeSpaceId) continue
      if (now - tab.lastActiveAt < 300_000 || this.agentControlSessions.has(tab.info.spaceId)) continue
      if (this.activity.protected(id) || tab.info.isAudible || tab.info.xRayEnabled) continue
      idle.push(id)
    }
    if (this.sleepBatch(idle)) this.broadcastState(true)
  }

  private isEligibleForAutoHibernate(
    tabId: string,
    includePinned = false,
    visible = visibleTabs(this.activeTabId, this.spaces.get(this.activeSpaceId))
  ): boolean {
    const managed = this.tabs.get(tabId)
    if (!managed || this.activity.protected(tabId) || visible.has(tabId)) return false
    const info = managed.info
    if (this.agentControlSessions.has(info.spaceId) || this.isAiTaskSpace(info.spaceId)) return false
    if (info.isInternal || info.isHibernated || !managed.view) return false
    if (!includePinned && info.isPinned) return false
    if (info.isAudible || info.xRayEnabled) return false
    return true
  }

  // ==================== Agent Live Control HUD, Interaction Lock & Virtual Cursor ====================
  getAgentControlState(spaceId: string): AgentControlState | null {
    return this.agentControlSessions.get(spaceId) ?? null
  }

  isAgentTaskStopped(spaceId: string): boolean {
    return this.agentStoppedSpaces.has(spaceId)
  }

  private pushAgentControlToTab(tabId: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed || managed.info.isInternal || !managed.view || managed.view.webContents.isDestroyed()) {
      return
    }
    const state: AgentControlState =
      this.agentControlSessions.get(managed.info.spaceId) ?? {
        spaceId: managed.info.spaceId,
        mode: 'inactive',
        source: 'mcp',
        taskTitle: '',
        statusText: '',
        updatedAt: Date.now()
      }
    try {
      managed.view.webContents.send(IPC.PAGE_AGENT_CONTROL_STATE, state)
    } catch {
      // Ignore closed webContents race
    }
  }

  private pushAgentControlToSpace(spaceId: string): void {
    for (const [tid, tab] of this.tabs.entries()) {
      if (tab.info.spaceId === spaceId) {
        this.pushAgentControlToTab(tid)
      }
    }
  }

  private resolveAgentWaiters(spaceId: string, result: 'agent-controlling' | 'stopped'): void {
    const set = this.agentHandbackWaiters.get(spaceId)
    if (!set || set.size === 0) return
    this.agentHandbackWaiters.delete(spaceId)
    for (const fn of set) {
      try {
        fn(result)
      } catch {
        // Ignore
      }
    }
  }

  beginAgentControl(
    spaceId: string,
    opts: {
      source: 'mcp' | 'autopilot'
      taskTitle: string
      statusText?: string
      forceResetStopped?: boolean
    }
  ): AgentControlState {
    if (opts.source === 'autopilot' && opts.forceResetStopped) this.agentStoppedSpaces.delete(spaceId)
    if (this.agentStoppedSpaces.has(spaceId)) throw Error('AGENT_STOPPED')
    const existing = this.agentControlSessions.get(spaceId)
    if (existing && existing.mode === 'user-controlling') {
      const updated: AgentControlState = {
        ...existing,
        taskTitle: opts.taskTitle || existing.taskTitle,
        updatedAt: Date.now()
      }
      this.agentControlSessions.set(spaceId, updated)
      this.pushAgentControlToSpace(spaceId)
      this.broadcastState()
      return updated
    }
    const next: AgentControlState = {
      spaceId,
      mode: 'agent-controlling',
      source: opts.source,
      taskTitle: opts.taskTitle || this.spaces.get(spaceId)?.name || 'AI 正在执行任务',
      statusText: opts.statusText || 'Agent 正在控制',
      handoffReason: undefined,
      topBannerText: undefined,
      cursor: existing?.cursor,
      updatedAt: Date.now()
    }
    this.agentControlSessions.set(spaceId, next)
    this.pushAgentControlToSpace(spaceId)
    this.broadcastState()
    return next
  }

  setAgentControlStatus(
    spaceId: string,
    statusText: string,
    opts?: { topBannerText?: string; taskTitle?: string }
  ): void {
    const cur = this.agentControlSessions.get(spaceId)
    if (!cur || cur.mode === 'inactive') return
    const next: AgentControlState = {
      ...cur,
      taskTitle: opts?.taskTitle ?? cur.taskTitle,
      statusText: cur.mode === 'user-controlling' ? cur.statusText : statusText,
      topBannerText: opts && 'topBannerText' in opts ? opts.topBannerText : cur.topBannerText,
      updatedAt: Date.now()
    }
    this.agentControlSessions.set(spaceId, next)
    this.pushAgentControlToSpace(spaceId)
    this.broadcastState()
  }

  emitAgentCursor(tabId: string, cursor: AgentCursorAction): void {
    const managed = this.tabs.get(tabId)
    if (!managed || managed.info.isInternal) return
    const spaceId = managed.info.spaceId
    const cur = this.agentControlSessions.get(spaceId)
    if (!cur || cur.mode !== 'agent-controlling') return

    const seq = this.agentCursorSeq++
    const payload = {
      x: typeof cursor.x === 'number' && Number.isFinite(cursor.x) ? Math.round(cursor.x) : undefined,
      y: typeof cursor.y === 'number' && Number.isFinite(cursor.y) ? Math.round(cursor.y) : undefined,
      label: cursor.label || '正在浏览网页',
      kind: cursor.kind || 'move',
      seq
    }
    cur.cursor = payload
    cur.topBannerText = undefined
    cur.updatedAt = Date.now()

    if (managed.view && !managed.view.webContents.isDestroyed()) {
      try {
        managed.view.webContents.send(IPC.PAGE_AGENT_CURSOR_ACTION, payload)
      } catch {
        // Ignore
      }
    }
  }

  async withAgentShieldBypass<T>(tabId: string, fn: () => Promise<T>, waitForPaint = false): Promise<T> {
    const tab = this.tabs.get(tabId)
    const wc = tab?.view?.webContents
    if (!tab || !wc || wc.isDestroyed()) throw Error('TAB_DESTROYED')
    const spaceId = tab.info.spaceId
    this.controls.check(spaceId)
    wc.send(IPC.PAGE_AGENT_SHIELD_BYPASS, true)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // A remounted background page needs a painted frame with the input shield removed.
      if (waitForPaint) {
        await Promise.race([
          wc.executeJavaScript('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))'),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(Error('INPUT_FRAME_TIMEOUT')), 2500)
          })
        ])
      } else {
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      const current = this.tabs.get(tabId)
      if (current?.view?.webContents !== wc || current.info.spaceId !== spaceId) throw Error('TARGET_MISMATCH')
      this.controls.check(spaceId)
      return await fn()
    } finally {
      clearTimeout(timer)
      if (!wc.isDestroyed()) {
        try {
          wc.send(IPC.PAGE_AGENT_SHIELD_BYPASS, false)
        } catch {
          // Ignore
        }
      }
    }
  }

  requestAgentHumanTakeover(
    spaceId: string,
    reason?: string,
    label = '需要你处理',
    source: 'mcp' | 'autopilot' = 'mcp'
  ): AgentControlState {
    const existing = this.agentControlSessions.get(spaceId)
    const next: AgentControlState = {
      spaceId,
      mode: 'user-controlling',
      source: existing?.source ?? source,
      taskTitle: existing?.taskTitle || this.spaces.get(spaceId)?.name || 'AI 协作任务',
      statusText: '你正在控制',
      handoffReason: reason || label,
      topBannerText: reason ? `${label}：${reason}` : undefined,
      updatedAt: Date.now()
    }
    this.agentControlSessions.set(spaceId, next)
    this.agentDownloads.pause(this, spaceId)
    this.files.invalidate(this, spaceId)
    this.setSpaceAttention(spaceId, true, label)
    this.pushAgentControlToSpace(spaceId)
    this.broadcastState(true)
    return next
  }

  handleAgentControlAction(
    spaceId: string,
    action: 'takeover' | 'handback' | 'stop'
  ): AgentControlState | null {
    const targetSpaceId = spaceId || this.activeSpaceId
    const existing = this.agentControlSessions.get(targetSpaceId)
    this.tasks.control(targetSpaceId, action)
    if (action === 'stop') this.agentDownloads.stop(this, targetSpaceId)
    if (action === 'takeover') {
      this.agentDownloads.pause(this, targetSpaceId)
      this.files.invalidate(this, targetSpaceId)
    }

    if (action === 'stop') {
      for (const task of this.tasks.list().filter(t => t.spaceId === targetSpaceId && t.state === 'stopped')) {
        if (task.source === 'autopilot') this.autopilot.stop(task.id)
        if (task.source === 'workflow') this.workflows.stopRun(task.id)
      }
      this.agentStoppedSpaces.add(targetSpaceId)
      this.agentControlSessions.delete(targetSpaceId)
      this.setSpaceAttention(targetSpaceId, false)
      this.pushAgentControlToSpace(targetSpaceId)
      this.resolveAgentWaiters(targetSpaceId, 'stopped')
      this.broadcastState(true)
      this.sendToast('已终止 Agent 任务，页面已恢复自由操作', 'info')
      return null
    }

    if (action === 'takeover') {
      const next: AgentControlState = {
        spaceId: targetSpaceId,
        mode: 'user-controlling',
        source: existing?.source ?? 'mcp',
        taskTitle: existing?.taskTitle || this.spaces.get(targetSpaceId)?.name || 'AI 任务空间',
        statusText: '你正在控制',
        handoffReason: undefined,
        topBannerText: undefined,
        updatedAt: Date.now()
      }
      this.agentControlSessions.set(targetSpaceId, next)
      this.pushAgentControlToSpace(targetSpaceId)
      this.broadcastState(true)
      this.sendToast('你已接管页面控制权，完成后点击下方「交还给 Agent」即可继续', 'info')
      return next
    }

    // action === 'handback'
    if (this.agentStoppedSpaces.has(targetSpaceId)) return null
    const next: AgentControlState = {
      spaceId: targetSpaceId,
      mode: 'agent-controlling',
      source: existing?.source ?? 'mcp',
      taskTitle: existing?.taskTitle || this.spaces.get(targetSpaceId)?.name || 'AI 任务空间',
      statusText: 'Agent 正在控制',
      handoffReason: undefined,
      topBannerText:
        (existing?.source ?? 'mcp') === 'mcp'
          ? '已交还控制权给 Agent · 可回到对话继续下达指令'
          : undefined,
      cursor: existing?.cursor,
      updatedAt: Date.now()
    }
    this.agentControlSessions.set(targetSpaceId, next)
    this.setSpaceAttention(targetSpaceId, false)
    this.pushAgentControlToSpace(targetSpaceId)
    this.resolveAgentWaiters(targetSpaceId, 'agent-controlling')
    this.broadcastState(true)
    return next
  }

  handlePageAgentControlAction(
    sender: WebContents,
    action: 'takeover' | 'handback' | 'stop'
  ): void {
    const tabId = this.findTabIdByWebContents(sender)
    const spaceId = tabId ? this.tabs.get(tabId)?.info.spaceId : this.activeSpaceId
    if (!spaceId) return
    this.handleAgentControlAction(spaceId, action)
  }

  clearAgentControl(spaceId: string): void {
    this.files.invalidate(this, spaceId)
    if (!this.agentControlSessions.has(spaceId)) return
    this.agentControlSessions.delete(spaceId)
    this.pushAgentControlToSpace(spaceId)
    this.resolveAgentWaiters(spaceId, 'stopped')
    this.broadcastState(true)
  }

  waitForAgentResume(
    spaceId: string,
    timeoutMs = 300_000,
    signal?: AbortSignal
  ): Promise<'agent-controlling' | 'stopped' | 'timeout'> {
    if (signal?.aborted || this.agentStoppedSpaces.has(spaceId)) {
      return Promise.resolve('stopped')
    }
    const cur = this.agentControlSessions.get(spaceId)
    if (!cur) return Promise.resolve('stopped')
    if (cur.mode === 'agent-controlling') return Promise.resolve('agent-controlling')

    return new Promise((resolve) => {
      let settled = false
      const finish = (res: 'agent-controlling' | 'stopped' | 'timeout'): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        const set = this.agentHandbackWaiters.get(spaceId)
        set?.delete(onResolve)
        if (set && set.size === 0) this.agentHandbackWaiters.delete(spaceId)
        resolve(res)
      }
      const onResolve = (res: 'agent-controlling' | 'stopped'): void => finish(res)
      const onAbort = (): void => finish('stopped')
      const timer = setTimeout(() => finish('timeout'), Math.max(1000, timeoutMs))

      let set = this.agentHandbackWaiters.get(spaceId)
      if (!set) {
        set = new Set()
        this.agentHandbackWaiters.set(spaceId, set)
      }
      set.add(onResolve)
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  // ==================== Background AI Task Space & MCP Agent Helpers ====================
  isAiTaskSpace(spaceId: string): boolean {
    return Boolean(this.spaces.get(spaceId)?.isAiTask)
  }

  listAiTaskSpaceIds(): string[] {
    return this.spaceOrder.filter((sid) => Boolean(this.spaces.get(sid)?.isAiTask))
  }

  selection() {
    return { activeTabId: this.activeTabId, activeSpaceId: this.activeSpaceId }
  }

  hasSpace(id: string): boolean {
    return this.spaces.has(id)
  }

  spaceTarget(id: string) {
    const space = this.spaces.get(id)
    if (!space) return null
    const selected = space.activeTabId && this.tabs.get(space.activeTabId)?.info.spaceId === id
      ? space.activeTabId : this.tabOrder.find(key => this.tabs.get(key)?.info.spaceId === id)
    return { id, name: space.name, isAiTask: Boolean(space.isAiTask), activeTabId: selected ?? null }
  }

  listSpaceInfo(): SpaceInfo[] {
    return spaceList(this.windowModel())
  }

  listTabInfo(spaceId?: string): Readonly<TabInfo>[] {
    const tabs: Readonly<TabInfo>[] = []
    for (const key of this.tabOrder) {
      const info = this.tabs.get(key)?.info
      if (info && (!spaceId || info.spaceId === spaceId)) tabs.push(info)
    }
    return tabs
  }

  getTabInfoById(tabId: string): TabInfo | null {
    const m = this.tabs.get(tabId)
    return m ? { ...m.info } : null
  }

  getSpaceInfoById(spaceId: string): SpaceInfo | null {
    return spaceSnapshot(this.windowModel(), spaceId)
  }

  private isPresented(id: string): boolean {
    if (this.spacesOverviewOpen || this.chromeModalOpen) return false
    return visibleTabs(this.activeTabId, this.spaces.get(this.activeSpaceId)).has(id)
  }

  private keepAgentSurface(tab: ManagedTab, view: WebContentsView): void {
    clearTimeout(tab.agentSurfaceTimer)
    // Detached pages retain DOM and navigation state but stop submitting animation frames.
    const release = (): void => {
      tab.agentSurfaceTimer = undefined
      if (this.disposed || this.window.isDestroyed() || view.webContents.isDestroyed() || tab.view !== view) return
      const id = tab.info.id
      if (this.activity.running(id)) {
        tab.agentSurfaceTimer = setTimeout(release, 2500)
        return
      }
      view.webContents.setBackgroundThrottling(true)
      const root = this.window.contentView
      if (!this.isPresented(id) && root.children.includes(view)) root.removeChildView(view)
    }
    tab.agentSurfaceTimer = setTimeout(release, 2500)
  }

  ensureTabReadyForAgent(
    tabId: string
  ): { tab: TabInfo; wc: WebContents; isBackground: boolean } | null {
    const managed = this.tabs.get(tabId)
    if (!managed) return null
    if (managed.info.isInternal) return null
    if (managed.info.isHibernated || !managed.view) {
      this.wakeTab(tabId)
    }
    const view = managed.view
    if (!view || view.webContents.isDestroyed()) return null
    managed.lastActiveAt = Date.now()
    const isBackground = !this.isPresented(tabId)
    this.keepAgentSurface(managed, view)
    if (isBackground) {
      // Mount silently behind opaque chromeView (index 0) so Chromium gives it a real
      // 1280x860 compositor surface without showing on screen or stealing user focus!
      try {
        const children = this.window.contentView.children
        if (!children.includes(view)) {
          this.window.contentView.addChildView(view, 0)
        }
      } catch {
        // Ignore if window is closing
      }
      const b = view.getBounds()
      if (b.width < 320 || b.height < 240) {
        view.setBounds({ x: 0, y: 0, width: 1280, height: 860 })
      }
      try {
        view.webContents.setBackgroundThrottling(false)
      } catch {
        // Ignore
      }
    }
    return { tab: { ...managed.info }, wc: view.webContents, isBackground }
  }

  waitForTabLoad(tabId: string, timeoutMs = 15_000) {
    return waitForPage(this.tabs.get(tabId), timeoutMs)
  }

  goBackTab(tabId: string): boolean {
    const wc = this.tabs.get(tabId)?.view?.webContents
    if (!wc || wc.isDestroyed() || !wc.navigationHistory.canGoBack()) return false
    wc.navigationHistory.goBack()
    return true
  }

  goForwardTab(tabId: string): boolean {
    const wc = this.tabs.get(tabId)?.view?.webContents
    if (!wc || wc.isDestroyed() || !wc.navigationHistory.canGoForward()) return false
    wc.navigationHistory.goForward()
    return true
  }

  reloadTab(tabId: string): boolean {
    const wc = this.tabs.get(tabId)?.view?.webContents
    if (!wc || wc.isDestroyed()) return false
    wc.reload()
    return true
  }

  hibernateTab(tabId: string, force = false): boolean {
    const managed = this.tabs.get(tabId)
    if (!managed) return false
    if (managed.info.isInternal || managed.info.isHibernated || !managed.view) return false
    if (!force && !this.isEligibleForAutoHibernate(tabId, false)) return false

    // If user manually forces hibernation on the active tab, switch to another tab first
    if (tabId === this.activeTabId) {
      const fallback = this.tabOrder.find((id) => id !== tabId)
      if (!fallback) return false
      this.switchTab(fallback)
    }

    if (!sleepPage(managed, tab => this.destroyPageView(tab))) return false
    this.notifyHibernation()
    return true
  }

  private notifyHibernation(): void {
    this.broadcastState(true)
    if (this.overlayMode === 'memory-popover') this.pushMemoryPopoverPayload()
  }

  private sleepBatch(ids: readonly string[], includeActive = false): number {
    let count = 0
    const destroy = (tab: ManagedTab) => this.destroyPageView(tab)
    for (const id of ids) {
      if (id === this.activeTabId && !includeActive) continue
      const tab = this.tabs.get(id)
      if (tab && sleepPage(tab, destroy)) count++
    }
    return count
  }

  private scheduleMemoryCheck(): void {
    if (this.disposed || this.memoryCheckTimer) return
    this.memoryCheckTimer = setTimeout(() => {
      this.memoryCheckTimer = undefined
      if (!this.disposed) this.enforceMemoryLimits()
    }, 150)
  }

  wakeTab(tabId: string): void {
    const tab = this.tabs.get(tabId)
    if (tab && resumePage(tab, this.attachPageViewForTab.bind(this), this.destroyPageView.bind(this), Date.now())) {
      this.scheduleMemoryCheck()
      this.broadcastState(true)
    }
  }

  hibernateBackgroundTabs(includePinned = false): number {
    const visible = visibleTabs(this.activeTabId, this.spaces.get(this.activeSpaceId))
    const ids = this.tabOrder.filter(id => this.isEligibleForAutoHibernate(id, includePinned, visible))
    const count = this.sleepBatch(ids)
    if (count) this.notifyHibernation()
    return count
  }

  enforceMemoryLimits(): number {
    const perf = this.settings.get().performance
    if (!perf?.memorySaverEnabled) return 0
    const visible = visibleTabs(this.activeTabId, this.spaces.get(this.activeSpaceId))
    const eligible = (id: string) => this.isEligibleForAutoHibernate(id, false, visible)
    const count = this.sleepBatch(planHibernation(this.tabOrder, this.tabs, eligible, perf, Date.now()))
    if (count) this.notifyHibernation()
    return count
  }

  getMemoryMetrics(): MemoryMetricsSnapshot {
    const metrics = app.getAppMetrics()
    let totalKB = 0
    let mainKB = 0
    let gpuKB = 0
    let rendererKB = 0
    let cpuPercent = 0
    const pidMemoryKB = new Map<number, number>()

    for (const proc of metrics) {
      // Use exclusive privateBytes (matches Windows Task Manager; avoids 6-7x shared DLL double-counting)
      const memKB = proc.memory?.privateBytes || proc.memory?.workingSetSize || 0
      totalKB += memKB
      cpuPercent += proc.cpu?.percentCPUUsage ?? 0
      pidMemoryKB.set(proc.pid, memKB)
      if (proc.type === 'Browser') mainKB += memKB
      else if (proc.type === 'GPU') gpuKB += memKB
      else if (proc.type === 'Tab') rendererKB += memKB
    }

    // Count how many live tabs share the same OS Renderer PID so shared site-instances split cleanly
    const pidShareCount = new Map<number, number>()
    for (const tab of this.tabs.values()) {
      if (tab.view && !tab.view.webContents.isDestroyed()) {
        const pid = tab.view.webContents.getOSProcessId()
        pidShareCount.set(pid, (pidShareCount.get(pid) ?? 0) + 1)
      }
    }

    let liveWebTabs = 0
    let hibernatedTabs = 0
    const tabs: TabMemoryInfo[] = []

    for (const id of this.tabOrder) {
      const managed = this.tabs.get(id)
      if (!managed) continue
      const info = managed.info
      let memoryMB = 0

      if (!info.isInternal) {
        if (info.isHibernated || !managed.view || managed.view.webContents.isDestroyed()) {
          hibernatedTabs++
        } else {
          liveWebTabs++
          const pid = managed.view.webContents.getOSProcessId()
          const shared = Math.max(1, pidShareCount.get(pid) ?? 1)
          const rawKB = pidMemoryKB.get(pid) ?? 0
          memoryMB = Math.round(rawKB / shared / 1024)
        }
      }

      tabs.push({
        tabId: info.id,
        title: info.title || info.url,
        url: info.url,
        favicon: info.favicon,
        memoryMB,
        isActive: info.id === this.activeTabId,
        isHibernated: info.isHibernated,
        isPinned: info.isPinned,
        isAudible: info.isAudible,
        isInternal: info.isInternal
      })
    }

    tabs.sort((a, b) => b.memoryMB - a.memoryMB)

    return {
      totalMB: Math.round(totalKB / 1024),
      mainMB: Math.round(mainKB / 1024),
      gpuMB: Math.round(gpuKB / 1024),
      rendererMB: Math.round(rendererKB / 1024),
      cpuPercent: Math.round(cpuPercent * 10) / 10,
      liveWebTabs,
      hibernatedTabs,
      tabs
    }
  }

  async boostMemory(): Promise<{
    hibernatedCount: number
    freedMB: number
    metrics: MemoryMetricsSnapshot
  }> {
    const before = this.getMemoryMetrics().totalMB
    const hibernatedCount = this.hibernateBackgroundTabs(false)
    this.cdp.trimMemory(this.activeTabId)

    for (const sess of getAllInitializedSessions()) {
      try {
        await sess.clearCodeCaches({})
      } catch {
        // Ignore code cache clear errors
      }
    }

    if (!this.chromeView.webContents.isDestroyed()) {
      void this.chromeView.webContents
        .executeJavaScript('if (typeof window.gc === "function") window.gc()')
        .catch(() => {})
    }

    const maybeGc = (global as unknown as { gc?: () => void }).gc
    if (typeof maybeGc === 'function') {
      try {
        maybeGc()
      } catch {
        // Ignore
      }
    }

    // Give closed Chromium renderer OS processes a brief moment to release working set
    await new Promise((r) => setTimeout(r, 380))
    const metrics = this.getMemoryMetrics()
    const freedMB = Math.max(0, before - metrics.totalMB)

    if (this.overlayMode === 'memory-popover') {
      this.pushMemoryPopoverPayload(metrics)
    }

    if (hibernatedCount > 0 || freedMB > 0) {
      this.sendToast(
        `内存优化完成：休眠 ${hibernatedCount} 个后台标签${freedMB > 0 ? `，释放约 ${freedMB} MB` : ''}`,
        'success'
      )
    } else {
      this.sendToast('当前内存状态已处于最佳水平', 'info')
    }

    return { hibernatedCount, freedMB, metrics }
  }

  openOrFocusInternal(url: string): void {
    const existing = this.tabOrder.find((id) => {
      const m = this.tabs.get(id)
      return m && m.info.spaceId === this.activeSpaceId && m.info.url === url
    })
    if (existing) {
      this.switchTab(existing)
    } else {
      this.createTab(url, true)
    }
  }

  switchTab(tabId: string): void {
    const target = this.tabs.get(tabId)
    if (!target) return
    if (this.overlayMode === 'find') {
      this.stopFindInPage()
    } else {
      this.hideOverlay()
    }
    this.pendingOverview = undefined
    this.overviewMode = 'closed'
    const prevTabId = this.activeTabId
    if (prevTabId && prevTabId !== tabId) {
      const prevManaged = this.tabs.get(prevTabId)
      if (prevManaged) {
        prevManaged.lastActiveAt = Date.now()
        if (prevManaged.view && !prevManaged.view.webContents.isDestroyed()) {
          prevManaged.view.webContents.setBackgroundThrottling(true)
        }
      }
    }

    this.activeSpaceId = target.info.spaceId
    const space = this.spaces.get(target.info.spaceId)
    if (space) {
      selectPane(space, tabId, target.info.isInternal)
      space.activeTabId = tabId
      space.lastActiveAt = Date.now()
      space.needsAttention = false
      space.attentionLabel = undefined
    }
    this.activeTabId = tabId
    target.lastActiveAt = Date.now()

    // Auto-expand collapsed group when switching into one of its tabs
    if (target.info.groupId) {
      const grp = this.tabGroups.get(target.info.groupId)
      if (grp?.collapsed) {
        grp.collapsed = false
      }
    }

    this.presentSelection()
    this.broadcastState(true)
  }

  private presentSelection(): void {
    this.collapsedTab = undefined
    const host = this.readingHost()
    if (host && this.readingEnabled(host)) this.syncReading()
    const space = this.spaces.get(this.activeSpaceId)
    if (!this.spacesOverviewOpen) {
      for (const id of visibleTabs(this.activeTabId, space)) {
        const tab = this.tabs.get(id)
        if (!tab || tab.info.spaceId !== this.activeSpaceId || tab.info.isInternal) continue
        if (tab.info.isHibernated || !tab.view || tab.view.webContents.isDestroyed()) {
          this.wakeTab(id)
        } else if (id === this.activeTabId) {
          retryInitialLoad(tab, () => this.broadcastState(false, false))
        }
      }
    }
    this.syncAttachedPageView()
    this.layoutViews()
  }

  closeTab(tabId: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return

    if (this.overlayMode === 'find') {
      this.stopFindInPage()
    } else {
      this.hideOverlay()
    }

    if (!managed.info.isInternal && managed.info.url) {
      const closed = { url: managed.info.url, title: managed.info.title }
      this.closedTabsStack.push(closed)
      if (managed.info.spaceId === this.activeSpaceId && !this.spacesOverviewOpen &&
          !this.spaces.get(this.activeSpaceId)?.isAiTask) {
        const index = this.tabOrder.indexOf(tabId)
        const { spaceId, groupId, containerId, isPinned } = managed.info
        this.utility?.show('已关闭「' + closed.title.slice(0, 48) + '」', () => {
          const pos = this.closedTabsStack.indexOf(closed)
          const container = containerId ? this.containers.list().find(c => c.id === containerId) : undefined
          if (pos < 0 || !this.spaces.has(spaceId) || (containerId && !container)) return
          this.closedTabsStack.splice(pos, 1)
          const id = this.createTab(closed.url, true, spaceId, container, {
            insertAt: index, groupId: groupId && this.tabGroups.has(groupId) ? groupId : undefined
          })
          if (isPinned) this.togglePinTab(id)
          if (this.activeTabId !== id) this.switchTab(id)
        })
      }
      if (this.closedTabsStack.length > MAX_CLOSED_STACK) {
        this.closedTabsStack.shift()
      }
    }

    clearTimeout(managed.agentSurfaceTimer)
    this.cdp.unregisterTab(tabId)
    if (managed.view) {
      try {
        if (!managed.view.webContents.isDestroyed()) {
          this.wcIdToTabId.delete(managed.view.webContents.id)
        }
      } catch {
        // Ignore
      }
      try {
        this.window.contentView.removeChildView(managed.view)
      } catch {
        // Not mounted
      }
      if (!managed.view.webContents.isDestroyed()) {
        managed.view.webContents.close()
      }
      managed.view = null
    }

    const spaceId = managed.info.spaceId
    const spaceTabOrderBefore = this.tabOrder.filter(
      (id) => this.tabs.get(id)?.info.spaceId === spaceId
    )
    const spaceIdx = spaceTabOrderBefore.indexOf(tabId)

    const idx = this.tabOrder.indexOf(tabId)
    this.warmup.clear(tabId)
    const pendingSem = this.semanticTimers.get(tabId)
    if (pendingSem) {
      clearTimeout(pendingSem)
      this.semanticTimers.delete(tabId)
    }
    this.memoryRecallByTab.delete(tabId)
    this.activity.forget(tabId)
    this.tabs.delete(tabId)
    this.tabThumbnails.delete(tabId)
    this.pendingPasswordSaves.delete(tabId)
    if (idx !== -1) this.tabOrder.splice(idx, 1)
    const wasPane = removePane(this.spaces.get(spaceId), tabId)
    this.pruneEmptyGroups()

    const remainingInSpace = this.tabOrder.filter(
      (id) => this.tabs.get(id)?.info.spaceId === spaceId
    )
    const space = this.spaces.get(spaceId)

    if (remainingInSpace.length === 0) {
      if (space) space.activeTabId = null
      if (this.activeTabId === tabId) this.activeTabId = null
      this.createTab('lucent://newtab', spaceId === this.activeSpaceId, spaceId)
      return
    }

    const nextInSpace = remainingInSpace[Math.min(Math.max(0, spaceIdx), remainingInSpace.length - 1)]
    if (space && space.activeTabId === tabId) {
      space.activeTabId = nextInSpace
    }
    if (this.activeTabId === tabId) {
      if (!this.spacesOverviewOpen) return this.switchTab(nextInSpace)
      this.activeTabId = nextInSpace
    } else if (wasPane && spaceId === this.activeSpaceId) {
      this.presentSelection()
    }
    this.broadcastState()
  }

  closeOtherTabs(keepTabId: string): void {
    const keepSpaceId = this.tabs.get(keepTabId)?.info.spaceId ?? this.activeSpaceId
    const toClose = this.tabOrder.filter((id) => {
      if (id === keepTabId) return false
      const m = this.tabs.get(id)
      return Boolean(m && m.info.spaceId === keepSpaceId && !m.info.isPinned)
    })
    for (const id of toClose) {
      this.closeTab(id)
    }
    this.switchTab(keepTabId)
  }

  closeTabsToRight(tabId: string): void {
    const spaceId = this.tabs.get(tabId)?.info.spaceId ?? this.activeSpaceId
    const spaceIds = this.tabOrder.filter((id) => this.tabs.get(id)?.info.spaceId === spaceId)
    const idx = spaceIds.indexOf(tabId)
    if (idx === -1) return
    const toClose = spaceIds.slice(idx + 1).filter((id) => !this.tabs.get(id)?.info.isPinned)
    for (const id of toClose) {
      this.closeTab(id)
    }
  }

  duplicateTab(tabId: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return
    this.createTab(managed.info.url, true)
  }

  togglePinTab(tabId: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return
    managed.info.isPinned = !managed.info.isPinned
    if (managed.info.isPinned) {
      managed.info.groupId = undefined
      this.pruneEmptyGroups()
    }
    this.normalizeTabOrder()
    this.broadcastState(true)
  }

  // ==================== First-Class Liquid Glass Tab Groups ====================
  private pruneEmptyGroups(): void {
    const usedGroupIds = new Set<string>()
    for (const tab of this.tabs.values()) {
      if (tab.info.groupId) usedGroupIds.add(tab.info.groupId)
    }
    for (const gid of [...this.tabGroupOrder]) {
      if (!usedGroupIds.has(gid)) {
        this.tabGroups.delete(gid)
      }
    }
    this.tabGroupOrder = this.tabGroupOrder.filter((gid) => this.tabGroups.has(gid))
  }

  private normalizeTabOrder(): void {
    const pinned: string[] = []
    const rest: string[] = []
    for (const id of this.tabOrder) {
      const m = this.tabs.get(id)
      if (!m) continue
      if (m.info.isPinned) {
        m.info.groupId = undefined
        pinned.push(id)
      } else {
        rest.push(id)
      }
    }

    // Keep tabs sharing the same groupId contiguous while preserving first-seen appearance order
    const emittedGroups = new Set<string>()
    const orderedRest: string[] = []
    for (const id of rest) {
      const gid = this.tabs.get(id)?.info.groupId
      if (!gid || !this.tabGroups.has(gid)) {
        orderedRest.push(id)
      } else if (!emittedGroups.has(gid)) {
        emittedGroups.add(gid)
        for (const memberId of rest) {
          if (this.tabs.get(memberId)?.info.groupId === gid) {
            orderedRest.push(memberId)
          }
        }
      }
    }

    this.tabOrder = [...pinned, ...orderedRest]
  }

  private pickNextGroupColor(): TabGroupColorId {
    const used = new Set([...this.tabGroups.values()].map((g) => g.color))
    const unused = GROUP_COLOR_CYCLE.find((c) => !used.has(c))
    return unused ?? GROUP_COLOR_CYCLE[(this.groupSeq - 1) % GROUP_COLOR_CYCLE.length]
  }

  createTabGroup(
    tabId?: string,
    name?: string,
    color?: TabGroupColorId,
    openEditor?: { x?: number; y?: number }
  ): string {
    const gid = `grp-${this.idPrefix}-${this.groupSeq++}`
    const targetTab = tabId ? this.tabs.get(tabId) : undefined
    const defaultName =
      name?.trim() ||
      (targetTab && !targetTab.info.isInternal
        ? friendlyDomainGroupName(targetTab.info.url)
        : `分组 ${this.tabGroupOrder.length + 1}`)

    const group: TabGroupInfo = {
      id: gid,
      name: defaultName,
      color: color ?? this.pickNextGroupColor(),
      collapsed: false
    }
    this.tabGroups.set(gid, group)
    this.tabGroupOrder.push(gid)

    if (targetTab) {
      targetTab.info.isPinned = false
      targetTab.info.groupId = gid
    } else {
      const newTabId = this.createTab('lucent://newtab', true)
      const created = this.tabs.get(newTabId)
      if (created) created.info.groupId = gid
    }

    this.pruneEmptyGroups()
    this.normalizeTabOrder()
    this.broadcastState(true)
    if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()

    if (openEditor) {
      this.showGroupEditor(gid, openEditor.x, openEditor.y)
    }
    return gid
  }

  updateTabGroup(
    groupId: string,
    patch: { name?: string; color?: TabGroupColorId; collapsed?: boolean }
  ): void {
    const grp = this.tabGroups.get(groupId)
    if (!grp) return
    if (typeof patch.name === 'string') {
      grp.name = patch.name.slice(0, 24)
    }
    if (patch.color) {
      grp.color = patch.color
    }
    if (typeof patch.collapsed === 'boolean') {
      grp.collapsed = patch.collapsed
    }
    this.broadcastState(true)
    if (this.overlayMode === 'group-editor' && this.activeEditingGroupId === groupId) {
      this.pushGroupEditorPayload(groupId)
    } else if (this.overlayMode === 'tabs-popover') {
      this.pushTabsPopoverPayload()
    }
  }

  toggleTabGroupCollapsed(groupId: string): void {
    const grp = this.tabGroups.get(groupId)
    if (!grp) return
    grp.collapsed = !grp.collapsed

    // If collapsing the group containing the active tab, move focus cleanly to a visible tab
    if (grp.collapsed && this.activeTabId) {
      const activeManaged = this.tabs.get(this.activeTabId)
      if (activeManaged?.info.groupId === groupId) {
        const visibleFallback = this.tabOrder.find((id) => {
          const m = this.tabs.get(id)
          if (!m) return false
          if (!m.info.groupId) return true
          return !this.tabGroups.get(m.info.groupId)?.collapsed
        })
        if (visibleFallback) {
          this.switchTab(visibleFallback)
        } else {
          this.createTab('lucent://newtab', true)
        }
        return
      }
    }

    this.broadcastState(true)
    if (this.overlayMode === 'group-editor' && this.activeEditingGroupId === groupId) {
      this.pushGroupEditorPayload(groupId)
    } else if (this.overlayMode === 'tabs-popover') {
      this.pushTabsPopoverPayload()
    }
  }

  assignTabToGroup(tabId: string, groupId: string | null): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return
    if (groupId && !this.tabGroups.has(groupId)) return

    if (groupId) {
      managed.info.isPinned = false
      managed.info.groupId = groupId
      const grp = this.tabGroups.get(groupId)
      if (grp) grp.collapsed = false
    } else {
      managed.info.groupId = undefined
    }

    this.pruneEmptyGroups()
    this.normalizeTabOrder()
    this.broadcastState(true)
    if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
  }

  createTabInGroup(groupId: string, url = 'lucent://newtab'): string | null {
    const grp = this.tabGroups.get(groupId)
    if (!grp) return null
    grp.collapsed = false
    const tabId = this.createTab(url, true)
    const managed = this.tabs.get(tabId)
    if (managed) {
      managed.info.groupId = groupId
      this.normalizeTabOrder()
      this.broadcastState(true)
    }
    return tabId
  }

  ungroupTabs(groupId: string): void {
    if (!this.tabGroups.has(groupId)) return
    for (const tab of this.tabs.values()) {
      if (tab.info.groupId === groupId) {
        tab.info.groupId = undefined
      }
    }
    this.tabGroups.delete(groupId)
    this.tabGroupOrder = this.tabGroupOrder.filter((id) => id !== groupId)
    this.broadcastState(true)
    if (this.overlayMode === 'group-editor') this.hideOverlay()
    else if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
    this.sendToast('已解散标签分组', 'info')
  }

  closeTabGroup(groupId: string): void {
    if (!this.tabGroups.has(groupId)) return
    const memberIds = this.tabOrder.filter((id) => this.tabs.get(id)?.info.groupId === groupId)
    for (const id of memberIds) {
      this.closeTab(id)
    }
    this.tabGroups.delete(groupId)
    this.tabGroupOrder = this.tabGroupOrder.filter((id) => id !== groupId)
    this.broadcastState(true)
    if (this.overlayMode === 'group-editor') this.hideOverlay()
    else if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
  }

  hibernateTabGroup(groupId: string): number {
    const grp = this.tabGroups.get(groupId)
    if (!grp) return 0
    const memberIds = this.tabOrder.filter((id) => this.tabs.get(id)?.info.groupId === groupId)
    // Switch first so the previous selection can join the same batch.
    grp.collapsed = true
    if (this.activeTabId && this.tabs.get(this.activeTabId)?.info.groupId === groupId) {
      const visibleFallback = this.tabOrder.find((id) => this.tabs.get(id)?.info.groupId !== groupId)
      if (visibleFallback) {
        this.switchTab(visibleFallback)
      }
    }
    const count = this.sleepBatch(memberIds)
    this.notifyHibernation()
    this.sendToast(
      count > 0 ? `分组「${grp.name}」已折叠并休眠 ${count} 个标签` : `分组「${grp.name}」已折叠`,
      'success'
    )
    return count
  }

  autoGroupTabsByDomain(): { groupsCreated: number; tabsGrouped: number } {
    const domainBuckets = new Map<string, string[]>()
    for (const id of this.tabOrder) {
      const m = this.tabs.get(id)
      if (!m || m.info.isInternal || m.info.isPinned || m.info.groupId) continue
      const domain = getRootDomain(m.info.url)
      if (!domain) continue
      const list = domainBuckets.get(domain) ?? []
      list.push(id)
      domainBuckets.set(domain, list)
    }

    let groupsCreated = 0
    let tabsGrouped = 0

    for (const [domain, ids] of domainBuckets.entries()) {
      const label = friendlyDomainGroupName(`https://${domain}`)
      const existingGroup = [...this.tabGroups.values()].find(
        (g) => g.name.toLowerCase() === label.toLowerCase()
      )

      if (existingGroup) {
        for (const id of ids) {
          const m = this.tabs.get(id)
          if (m) {
            m.info.groupId = existingGroup.id
            tabsGrouped++
          }
        }
      } else if (ids.length >= 2) {
        const gid = `grp-${this.idPrefix}-${this.groupSeq++}`
        this.tabGroups.set(gid, {
          id: gid,
          name: label,
          color: this.pickNextGroupColor(),
          collapsed: false
        })
        this.tabGroupOrder.push(gid)
        groupsCreated++
        for (const id of ids) {
          const m = this.tabs.get(id)
          if (m) {
            m.info.groupId = gid
            tabsGrouped++
          }
        }
      }
    }

    if (tabsGrouped > 0) {
      this.normalizeTabOrder()
      this.broadcastState(true)
      if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
      this.sendToast(`智能整理完成：归入 ${tabsGrouped} 个标签（新建 ${groupsCreated} 组）`, 'success')
    } else {
      this.sendToast('暂无可自动合并的同域名未分组标签（需 ≥ 2 个同站点标签）', 'info')
    }

    return { groupsCreated, tabsGrouped }
  }

  deduplicateTabs(): number {
    const seen = new Set<string>()
    const toClose: string[] = []
    // Prioritize keeping active tab and pinned tabs
    const prioritized = [...this.tabOrder].sort((a, b) => {
      if (a === this.activeTabId) return -1
      if (b === this.activeTabId) return 1
      const pa = this.tabs.get(a)?.info.isPinned ? 0 : 1
      const pb = this.tabs.get(b)?.info.isPinned ? 0 : 1
      return pa - pb
    })

    for (const id of prioritized) {
      const m = this.tabs.get(id)
      if (!m || m.info.isInternal) continue
      const key = m.info.url.replace(/#.*$/, '')
      if (seen.has(key)) {
        toClose.push(id)
      } else {
        seen.add(key)
      }
    }

    for (const id of toClose) {
      this.closeTab(id)
    }

    if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
    this.sendToast(
      toClose.length > 0 ? `已清理 ${toClose.length} 个重复标签页` : '没有检测到重复打开的网页',
      toClose.length > 0 ? 'success' : 'info'
    )
    return toClose.length
  }

  toggleMuteTab(tabId: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed?.view || managed.view.webContents.isDestroyed()) return
    const nextMuted = !managed.info.isMuted
    managed.view.webContents.setAudioMuted(nextMuted)
    managed.info.isMuted = nextMuted
    this.broadcastState()
    this.sendToast(nextMuted ? '标签页已静音' : '已取消静音', 'info')
  }

  reopenClosedTab(): void {
    const last = this.closedTabsStack.pop()
    if (!last) return
    this.utility?.show('')
    this.createTab(last.url, true)
  }

  navigate(tabId: string, rawUrl: string): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return

    this.hideOverlay()
    const url = rawUrl.trim()
    if (isInternalUrl(url)) {
      this.destroyPageView(managed)
      managed.info.isHibernated = false
      managed.lastLoadError = undefined
      managed.info.url = url
      managed.info.title = getInternalTitle(url)
      managed.info.isInternal = true
      this.tabThumbnails.delete(tabId)
      delete managed.info.siteColor
      setLoadStage(managed)
      managed.info.canGoBack = false
      managed.info.canGoForward = false
      managed.info.favicon = undefined
      managed.info.isMuted = false
      managed.info.isAudible = false
      const wasPane = removePane(this.spaces.get(managed.info.spaceId), tabId)
      if (this.activeTabId === tabId || (wasPane && managed.info.spaceId === this.activeSpaceId)) {
        this.presentSelection()
      }
      this.broadcastState()
      return
    }

    managed.info.isInternal = false
    if (managed.info.url !== url) this.tabThumbnails.delete(tabId)
    managed.info.url = url

    if (!managed.view || managed.view.webContents.isDestroyed()) {
      resumePage(managed, this.attachPageViewForTab.bind(this), this.destroyPageView.bind(this), Date.now())
      this.scheduleMemoryCheck()
    } else {
      beginLoad(managed, url, () => this.broadcastState())
    }

    if (this.activeTabId === tabId) {
      this.syncAttachedPageView()
      this.layoutViews()
    }
    this.broadcastState()
  }

  submitOmnibox(rawInput: string): OmniboxCommandResult {
    const trimmed = rawInput.trim()
    if (!trimmed) return { handledAs: 'internal' }

    if (/^\/ask\s+/i.test(trimmed)) {
      const prompt = trimmed.replace(/^\/ask\s+/i, '').trim()
      if (prompt) {
        if (!this.sidebarOpen) this.setSidebar(true)
        this.chromeView.webContents.send(IPC.CHROME_OMNIBOX_ASK, prompt)
      }
      return { handledAs: 'ai-ask', prompt }
    }

    const targetTabId = this.activeTabId ?? this.createTab('lucent://newtab', true)

    if (/^\?\s+/.test(trimmed)) {
      const query = trimmed.replace(/^\?\s+/, '').trim()
      const searchUrl = buildSearchUrl(query, this.settings.get().searchEngine)
      this.navigate(targetTabId, searchUrl)
      return { handledAs: 'search' }
    }

    const normalizedUrl = normalizeUrlInput(trimmed)
    if (normalizedUrl) {
      this.navigate(targetTabId, normalizedUrl)
      return {
        handledAs: isInternalUrl(normalizedUrl) ? 'internal' : 'navigate'
      }
    }

    const searchUrl = buildSearchUrl(trimmed, this.settings.get().searchEngine)
    this.navigate(targetTabId, searchUrl)
    return { handledAs: 'search' }
  }

  goBack(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const wc = this.getTabWebContents(id)
    if (wc?.navigationHistory.canGoBack()) {
      wc.navigationHistory.goBack()
    }
  }

  goForward(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const wc = this.getTabWebContents(id)
    if (wc?.navigationHistory.canGoForward()) {
      wc.navigationHistory.goForward()
    }
  }

  reload(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const managed = this.tabs.get(id)
    if (managed && !managed.info.isInternal && (managed.info.isHibernated || !managed.view)) {
      this.wakeTab(id)
      this.syncAttachedPageView()
      this.layoutViews()
      this.broadcastState(true)
      return
    }
    if (managed?.info.pageCover && !managed.view?.webContents.getURL() && /^https?:\/\//i.test(managed.info.url)) {
      beginLoad(managed, managed.info.url, () => this.broadcastState())
      this.broadcastState(true)
      return
    }
    this.getTabWebContents(id)?.reload()
  }

  stop(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const tab = this.tabs.get(id)
    if (tab?.info.isLoading) {
      setLoadStage(tab, 'stopped')
      this.broadcastState(false, false)
    }
    this.getTabWebContents(id)?.stop()
  }

  printPage(tabId?: string): void {
    const id = tabId ?? this.activeTabId
    if (!id) return
    const wc = this.getTabWebContents(id)
    if (wc) {
      wc.print({})
    }
  }

  zoomTab(action: 'in' | 'out' | 'reset', tabId?: string): number {
    const id = tabId ?? this.activeTabId
    if (!id) return 1
    const managed = this.tabs.get(id)
    const wc = this.getTabWebContents(id)
    if (!managed || !wc) return 1

    const cur = wc.getZoomFactor()
    let next = this.settings.get().browser.defaultZoom || 1
    if (action === 'in') {
      next = ZOOM_STEPS.find((z) => z > cur + 0.01) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
    } else if (action === 'out') {
      next = [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.01) ?? ZOOM_STEPS[0]
    }

    wc.setZoomFactor(next)
    managed.info.zoomFactor = next
    this.broadcastState()
    if (this.overlayMode === 'app-menu') {
      this.pushAppMenuPayload()
    }
    this.sendToast(`页面缩放 ${Math.round(next * 100)}%`, 'info')
    return next
  }

  removeBookmarkWithUndo(id: string): void {
    const item = this.data.listBookmarks().find(b => b.id === id)
    if (!item) return
    this.data.removeBookmark(id)
    this.utility.show('已移除「' + item.title.slice(0, 48) + '」', () => {
      if (this.data.isBookmarked(item.url)) return
      this.data.toggleBookmark(item.url, item.title, item.favicon, item.folder)
      this.broadcastBookmarks()
      this.onBroadcastGlobal?.(other => {
        if (other !== this) other.broadcastBookmarks()
      })
    })
  }

  toggleBookmarkForActiveTab(): boolean {
    if (!this.activeTabId) return false
    const info = this.getTabInfo(this.activeTabId)
    if (!info || info.isInternal) return false
    const item = this.data.listBookmarks().find(b => b.url === info.url)
    if (item) {
      this.removeBookmarkWithUndo(item.id)
      this.broadcastBookmarks()
      return false
    }
    const res = this.data.toggleBookmark(info.url, info.title, info.favicon)
    this.broadcastBookmarks()
    this.sendToast(res.bookmarked ? '已添加到书签' : '已取消收藏', res.bookmarked ? 'success' : 'info')
    return res.bookmarked
  }

  // ==================== Built-in Liquid Glass Context Menus (Replaces OS Native Menu) ====================
  private openCustomContextMenu(
    x: number,
    y: number,
    entries: Array<{ item: ContextMenuItem; action?: () => void }>,
    title?: string
  ): void {
    const menuId = `ctx-${this.menuSeq++}`
    this.activeContextMenuId = menuId
    this.activeContextActions.clear()

    const items: ContextMenuItem[] = []
    for (const entry of entries) {
      items.push(entry.item)
      if (entry.action && !entry.item.disabled && entry.item.type !== 'separator') {
        this.activeContextActions.set(entry.item.id, entry.action)
      }
    }

    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('context-menu', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'context-menu',
        theme: this.settings.get().theme,
        menuId,
        x: Math.round(x),
        y: Math.round(y),
        viewportWidth,
        viewportHeight,
        title,
        items
      })
      view.webContents.focus()
    })
  }

  executeContextMenuItem(menuId: string, itemId: string): void {
    if (menuId !== this.activeContextMenuId) return
    const action = this.activeContextActions.get(itemId)
    this.hideOverlay()
    if (action) {
      action()
    }
  }

  showTabContextMenu(tabId: string, x?: number, y?: number): void {
    const managed = this.tabs.get(tabId)
    if (!managed) return
    const info = managed.info
    const idx = this.tabOrder.indexOf(tabId)
    const hasRightTabs = idx !== -1 && idx < this.tabOrder.length - 1
    const hasOtherTabs = this.tabOrder.length > 1
    const bookmarked = !info.isInternal && this.data.isBookmarked(info.url)

    const existingGroups = this.tabGroupOrder
      .map((gid) => this.tabGroups.get(gid))
      .filter((g): g is TabGroupInfo => Boolean(g))
    const currentGroup = info.groupId ? this.tabGroups.get(info.groupId) : null

    const groupMenuEntries: Array<{ item: ContextMenuItem; action?: () => void }> = [
      {
        item: {
          id: 'group-create-new',
          label: '加入新建分组...',
          icon: 'folder-plus',
          accent: true
        },
        action: () =>
          this.createTabGroup(tabId, undefined, undefined, {
            x: typeof x === 'number' ? x : 200,
            y: typeof y === 'number' ? y : TOP_LAYOUT_HEADER_HEIGHT
          })
      }
    ]

    if (currentGroup) {
      groupMenuEntries.push(
        {
          item: {
            id: 'group-edit-current',
            label: `编辑分组「${currentGroup.name}」`,
            icon: 'folder'
          },
          action: () =>
            this.showGroupEditor(
              currentGroup.id,
              typeof x === 'number' ? x : 200,
              typeof y === 'number' ? y : TOP_LAYOUT_HEADER_HEIGHT
            )
        },
        {
          item: {
            id: 'group-remove-tab',
            label: '移出当前分组',
            icon: 'ungroup'
          },
          action: () => this.assignTabToGroup(tabId, null)
        }
      )
    }

    for (const grp of existingGroups.filter((g) => g.id !== info.groupId).slice(0, 4)) {
      groupMenuEntries.push({
        item: {
          id: `group-assign-${grp.id}`,
          label: `移入分组「${grp.name}」`,
          icon: 'folder'
        },
        action: () => this.assignTabToGroup(tabId, grp.id)
      })
    }

    const entries: Array<{ item: ContextMenuItem; action?: () => void }> = [
      {
        item: { id: 'new-tab', label: '新建标签页', shortcut: 'Ctrl+T', icon: 'plus' },
        action: () => this.createTab('lucent://newtab', true)
      },
      { item: { id: 'sep-grp', type: 'separator' } },
      ...groupMenuEntries,
      { item: { id: 'sep-1', type: 'separator' } },
      {
        item: {
          id: 'reload',
          label: '重新加载',
          shortcut: 'Ctrl+R',
          icon: 'reload',
          disabled: info.isInternal
        },
        action: () => this.reload(tabId)
      },
      {
        item: { id: 'duplicate', label: '复制标签页', icon: 'copy' },
        action: () => this.duplicateTab(tabId)
      },
      {
        item: { id: 'detach-window', label: '移至独立新窗口', icon: 'external' },
        action: () => void this.detachTabToNewWindow(tabId)
      },
      {
        item: {
          id: 'split-with',
          label: '同屏分屏并排查看',
          icon: 'external',
          disabled: info.isInternal || tabId === this.activeTabId
        },
        action: () => this.setSplitView({ tabId })
      },
      {
        item: {
          id: 'pin',
          label: info.isPinned ? '取消固定标签页' : '固定标签页',
          icon: 'pin',
          checked: info.isPinned
        },
        action: () => this.togglePinTab(tabId)
      },
      {
        item: {
          id: 'mute',
          label: info.isMuted ? '取消静音' : '静音标签页',
          icon: info.isMuted ? 'unmute' : 'mute',
          disabled: info.isInternal
        },
        action: () => this.toggleMuteTab(tabId)
      },
      {
        item: {
          id: 'bookmark',
          label: bookmarked ? '取消收藏此页' : '收藏此标签页',
          shortcut: 'Ctrl+D',
          icon: 'star',
          disabled: info.isInternal
        },
        action: () => {
          const item = this.data.listBookmarks().find(b => b.url === info.url)
          if (item) {
            this.removeBookmarkWithUndo(item.id)
            this.broadcastBookmarks()
            return
          }
          const res = this.data.toggleBookmark(info.url, info.title, info.favicon)
          this.broadcastBookmarks()
          this.sendToast(res.bookmarked ? '已添加到书签' : '已取消收藏', res.bookmarked ? 'success' : 'info')
        }
      },
      {
        item: { id: 'copy-url', label: '复制网址', icon: 'link' },
        action: () => {
          clipboard.writeText(info.url)
          this.sendToast('网址已复制', 'success')
        }
      },
      { item: { id: 'sep-2', type: 'separator' } },
      {
        item: {
          id: 'xray',
          label: info.xRayEnabled ? '关闭 Network X-Ray 透视' : '开启 Network X-Ray 透视',
          icon: 'radar',
          accent: info.xRayEnabled,
          disabled: info.isInternal
        },
        action: () => void this.cdp.toggleXRay(tabId)
      },
      {
        item: {
          id: 'hibernate-tab',
          label: info.isHibernated ? '唤醒此标签页' : '休眠标签页（释放内存）',
          icon: info.isHibernated ? 'zap' : 'moon',
          disabled: info.isInternal
        },
        action: () => {
          if (info.isHibernated) {
            this.switchTab(tabId)
          } else {
            const ok = this.hibernateTab(tabId, true)
            if (ok) this.sendToast('标签页已休眠，内存已释放', 'success')
          }
        }
      },
      {
        item: {
          id: 'hibernate-others',
          label: '休眠所有其他后台标签',
          icon: 'moon',
          disabled: !hasOtherTabs
        },
        action: () => {
          const count = this.hibernateBackgroundTabs(false)
          this.sendToast(
            count > 0 ? `已休眠 ${count} 个后台标签页` : '没有可休眠的后台网页标签',
            count > 0 ? 'success' : 'info'
          )
        }
      },
      {
        item: {
          id: 'devtools',
          label: '开发者工具',
          shortcut: 'F12',
          icon: 'code'
        },
        action: () => {
          this.openDevTools(tabId)
        }
      },
      { item: { id: 'sep-3', type: 'separator' } },
      {
        item: { id: 'close', label: '关闭标签页', shortcut: 'Ctrl+W', icon: 'close', danger: true },
        action: () => this.closeTab(tabId)
      },
      {
        item: {
          id: 'close-others',
          label: '关闭其他标签页',
          icon: 'close-others',
          disabled: !hasOtherTabs
        },
        action: () => this.closeOtherTabs(tabId)
      },
      {
        item: {
          id: 'close-right',
          label: '关闭右侧标签页',
          icon: 'close-right',
          disabled: !hasRightTabs
        },
        action: () => this.closeTabsToRight(tabId)
      },
      {
        item: {
          id: 'reopen',
          label: '重新打开已关闭的标签页',
          shortcut: 'Ctrl+Shift+T',
          icon: 'reopen',
          disabled: this.closedTabsStack.length === 0
        },
        action: () => this.reopenClosedTab()
      }
    ]

    const posX = typeof x === 'number' ? x : 160
    const posY = typeof y === 'number' ? y : TOP_LAYOUT_HEADER_HEIGHT
    this.openCustomContextMenu(posX, posY, entries, info.title || '标签页')
  }

  private showPageContextMenu(
    tabId: string,
    wc: WebContents,
    params: Electron.ContextMenuParams
  ): void {
    const managed = this.tabs.get(tabId)
    const pageBounds = managed?.view?.getBounds() ?? { x: 12, y: TOP_LAYOUT_HEADER_HEIGHT }
    const screenX = pageBounds.x + params.x
    const screenY = pageBounds.y + params.y

    const entries: Array<{ item: ContextMenuItem; action?: () => void }> = []

    if (params.linkURL) {
      entries.push(
        {
          item: { id: 'peek-link', label: '轻窗预览链接 (Shift+点击)', icon: 'sparkles', accent: true },
          action: () => this.openPeek(params.linkURL)
        },
        {
          item: { id: 'open-link', label: '在新标签页中打开链接', icon: 'external' },
          action: () => this.openLinkFromTab(tabId, params.linkURL)
        },
        {
          item: { id: 'split-link', label: '在右侧分屏中打开链接', icon: 'copy' },
          action: () => this.setSplitView({ url: params.linkURL })
        },
        {
          item: { id: 'copy-link', label: '复制链接地址', icon: 'link' },
          action: () => {
            clipboard.writeText(params.linkURL)
            this.sendToast('链接已复制', 'success')
          }
        },
        { item: { id: 'sep-link', type: 'separator' } }
      )
    }

    if (params.mediaType === 'image' && params.srcURL) {
      entries.push(
        {
          item: { id: 'open-img', label: '在新标签页中打开图片', icon: 'image' },
          action: () => this.createTab(params.srcURL, true)
        },
        {
          item: { id: 'copy-img', label: '复制图片', icon: 'copy' },
          action: () => wc.copyImageAt(params.x, params.y)
        },
        {
          item: { id: 'copy-img-url', label: '复制图片地址', icon: 'link' },
          action: () => {
            clipboard.writeText(params.srcURL)
            this.sendToast('图片地址已复制', 'success')
          }
        },
        {
          item: { id: 'save-img', label: '图片另存为...', icon: 'download' },
          action: () => wc.downloadURL(params.srcURL)
        },
        { item: { id: 'sep-img', type: 'separator' } }
      )
    }

    const sel = params.selectionText?.trim()
    if (sel) {
      const shortSel = sel.length > 16 ? `${sel.slice(0, 16)}…` : sel
      entries.push(
        {
          item: {
            id: 'ai-explain',
            label: `用 Lucent AI 解释「${shortSel}」`,
            icon: 'sparkles',
            accent: true
          },
          action: () => {
            this.setSidebar(true)
            this.chromeView.webContents.send(IPC.CHROME_SELECTION_ACTION, {
              action: 'explain',
              payload: {
                tabId,
                text: sel,
                contextBefore: '',
                contextAfter: '',
                rect: { x: params.x, y: params.y, width: 10, height: 10 }
              }
            })
          }
        },
        {
          item: { id: 'search-sel', label: `搜索「${shortSel}」`, icon: 'search' },
          action: () => {
            const url = buildSearchUrl(sel, this.settings.get().searchEngine)
            this.createTab(url, true)
          }
        },
        {
          item: { id: 'copy-sel', label: '复制文本', shortcut: 'Ctrl+C', icon: 'copy' },
          action: () => wc.copy()
        },
        { item: { id: 'sep-sel', type: 'separator' } }
      )
    }

    if (params.isEditable) {
      if (params.misspelledWord) {
        const suggestions = (params.dictionarySuggestions || []).slice(0, 5)
        for (let i = 0; i < suggestions.length; i++) {
          const sug = suggestions[i]
          entries.push({
            item: { id: `spell-fix-${i}`, label: `拼写更正：${sug}`, icon: 'sparkles', accent: true },
            action: () => wc.replaceMisspelling(sug)
          })
        }
        entries.push(
          {
            item: {
              id: 'spell-add-dict',
              label: `将「${params.misspelledWord}」添加到词典`,
              icon: 'plus'
            },
            action: () => {
              wc.session.addWordToSpellCheckerDictionary(params.misspelledWord)
              this.sendToast(`已添加到词典：${params.misspelledWord}`, 'success')
            }
          },
          { item: { id: 'sep-spell', type: 'separator' } }
        )
      }

      const autofillProfiles = this.autofill.list().slice(0, 3)
      if (autofillProfiles.length > 0) {
        for (const prof of autofillProfiles) {
          entries.push({
            item: {
              id: `autofill-${prof.id}`,
              label: `自动填充资料「${prof.label}」`,
              icon: 'zap',
              accent: true
            },
            action: () => this.fillAutofillProfileIntoActiveTab(prof.id)
          })
        }
        entries.push({ item: { id: 'sep-autofill', type: 'separator' } })
      }

      entries.push(
        {
          item: { id: 'undo', label: '撤销', shortcut: 'Ctrl+Z', icon: 'undo' },
          action: () => wc.undo()
        },
        {
          item: { id: 'redo', label: '重做', shortcut: 'Ctrl+Y', icon: 'redo' },
          action: () => wc.redo()
        },
        { item: { id: 'sep-edit', type: 'separator' } },
        {
          item: { id: 'cut', label: '剪切', shortcut: 'Ctrl+X', icon: 'scissors' },
          action: () => wc.cut()
        },
        {
          item: { id: 'copy-edit', label: '复制', shortcut: 'Ctrl+C', icon: 'copy' },
          action: () => wc.copy()
        },
        {
          item: { id: 'paste', label: '粘贴', shortcut: 'Ctrl+V', icon: 'clipboard' },
          action: () => wc.paste()
        },
        {
          item: { id: 'select-all', label: '全选', shortcut: 'Ctrl+A', icon: 'select-all' },
          action: () => wc.selectAll()
        },
        { item: { id: 'sep-edit-2', type: 'separator' } }
      )
    }

    entries.push(
      {
        item: {
          id: 'back',
          label: '后退',
          icon: 'back',
          disabled: !wc.navigationHistory.canGoBack()
        },
        action: () => wc.navigationHistory.goBack()
      },
      {
        item: {
          id: 'forward',
          label: '前进',
          icon: 'forward',
          disabled: !wc.navigationHistory.canGoForward()
        },
        action: () => wc.navigationHistory.goForward()
      },
      {
        item: { id: 'reload', label: '重新加载', shortcut: 'Ctrl+R', icon: 'reload' },
        action: () => wc.reload()
      },
      { item: { id: 'sep-page', type: 'separator' } },
      {
        item: { id: 'find', label: '在网页中查找...', shortcut: 'Ctrl+F', icon: 'search' },
        action: () => this.showFindBar()
      },
      {
        item: { id: 'save-page', label: '网页另存为...', shortcut: 'Ctrl+S', icon: 'download' },
        action: () => void this.savePageAs(tabId)
      },
      {
        item: { id: 'export-pdf', label: '导出页面为 PDF...', icon: 'printer' },
        action: () => void this.exportPageToPdf(tabId)
      },
      {
        item: { id: 'print', label: '打印...', shortcut: 'Ctrl+P', icon: 'printer' },
        action: () => wc.print({})
      },
      {
        item: { id: 'view-source', label: '查看网页源代码', shortcut: 'Ctrl+U', icon: 'code' },
        action: () => this.viewPageSource(tabId)
      },
      ...(params.mediaType === 'video'
        ? [
            {
              item: { id: 'pip-video', label: '画中画播放视频 (PiP)', icon: 'external' as const, accent: true },
              action: () => void this.togglePictureInPicture(tabId)
            }
          ]
        : []),
      { item: { id: 'sep-dev', type: 'separator' } },
      {
        item: {
          id: 'inspect',
          label: '检查元素',
          shortcut: 'F12',
          icon: 'inspect',
          accent: true
        },
        action: () => this.inspectElementAt(tabId, params.x, params.y)
      }
    )

    this.openCustomContextMenu(screenX, screenY, entries)
  }

  // ==================== Built-in Liquid Glass Floating Popovers ====================
  showBrowserAppMenu(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'app-menu') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 118,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('app-menu', view)
      this.pushAppMenuPayload()
      view.webContents.focus()
    })
  }

  private pushAppMenuPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const active = this.activeTabId ? this.tabs.get(this.activeTabId)?.info : null
    const isWeb = Boolean(active && !active.isInternal)
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'app-menu',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      isWeb,
      readingHost: this.readingHost(),
      readingEnabled: this.readingEnabled(this.readingHost() ?? ''),
      zoomPct: Math.round((active?.zoomFactor ?? 1) * 100),
      isBookmarked: Boolean(isWeb && active && this.data.isBookmarked(active.url)),
      isFullScreen: this.window.isFullScreen(),
      xRayEnabled: Boolean(active?.xRayEnabled),
      canReopenClosedTab: this.closedTabsStack.length > 0,
      devtoolsOpen: this.isActiveDevToolsOpen(),
      devtoolsDock: this.devtoolsDock,
      activeDownloadsCount: this.data.getActiveDownloadCount()
    })
  }

  private editingBookmark = false

  showBookmarksPopover(anchorX?: number, anchorY?: number, editing = false): void {
    this.editingBookmark = editing
    if (this.overlayMode === 'bookmarks-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 220,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('bookmarks-popover', view)
      this.pushBookmarksPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushBookmarksPopoverPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const active = this.activeTabId ? this.tabs.get(this.activeTabId)?.info : null
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'bookmarks-popover',
      editing: this.editingBookmark,
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      bookmarks: this.data.listBookmarks(),
      currentTab: active
        ? {
            url: active.url,
            title: active.title,
            favicon: active.favicon,
            isWeb: !active.isInternal
          }
        : null
    })
  }

  showDownloadsPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'downloads-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 188,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('downloads-popover', view)
      this.pushDownloadsPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushDownloadsPopoverPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'downloads-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      downloads: this.data.listDownloads()
    })
  }

  showHistoryPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'history-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 252,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('history-popover', view)
      this.pushHistoryPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushHistoryPopoverPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'history-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      history: this.data.listHistory().slice(0, 60)
    })
  }

  showMemoryPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'memory-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 252,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('memory-popover', view)
      this.pushMemoryPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushMemoryPopoverPayload(precomputed?: MemoryMetricsSnapshot): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    const perf = this.settings.get().performance
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'memory-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      metrics: precomputed ?? this.getMemoryMetrics(),
      memorySaverEnabled: perf.memorySaverEnabled,
      maxActiveTabs: perf.maxActiveTabs
    })
  }

  showTabsPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'tabs-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : Math.round(width / 2),
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('tabs-popover', view)
      this.pushTabsPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushTabsPopoverPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    const snap = activeTabList(this.windowModel(), this.enrichTab.bind(this))
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'tabs-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      tabs: snap.tabs,
      tabGroups: snap.tabGroups,
      activeTabId: snap.activeTabId
    })
  }

  showGroupEditor(groupId: string, anchorX?: number, anchorY?: number): void {
    if (!this.tabGroups.has(groupId)) return
    if (this.overlayMode === 'group-editor' && this.activeEditingGroupId === groupId) {
      this.hideOverlay()
      return
    }
    this.activeEditingGroupId = groupId
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : 220,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('group-editor', view)
      this.pushGroupEditorPayload(groupId)
      view.webContents.focus()
    })
  }

  private pushGroupEditorPayload(groupId: string): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const group = this.tabGroups.get(groupId)
    if (!group) {
      this.hideOverlay()
      return
    }
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    const tabCount = this.tabOrder.filter((id) => this.tabs.get(id)?.info.groupId === groupId).length
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'group-editor',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      group: { ...group },
      tabCount
    })
  }

  // ==================== Password Vault Popover, Save Banner & Autofill ====================
  showPasswordsPopover(
    anchorX?: number,
    anchorY?: number,
    unlockError?: string,
    anchorAlign: 'left' | 'right' = 'right'
  ): void {
    if (this.overlayMode === 'passwords-popover' && !unlockError) {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPasswordsPopoverAlign = anchorAlign
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : Math.round(width * 0.62),
      y: typeof anchorY === 'number' ? anchorY : this.getHeaderHeight()
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('passwords-popover', view)
      this.pushPasswordsPopoverPayload(unlockError)
      view.webContents.focus()
    })
  }

  private pushPasswordsPopoverPayload(unlockError?: string): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const active = this.activeTabId ? this.tabs.get(this.activeTabId)?.info : null
    const space = this.spaces.get(this.activeSpaceId)
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    const isWeb = Boolean(active && !active.isInternal)
    const parsed = isWeb && active ? normalizeOriginAndHost(active.url) : null
    const pendingRec = this.activeTabId ? this.pendingPasswordSaves.get(this.activeTabId) : undefined

    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'passwords-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      anchorAlign: this.lastPasswordsPopoverAlign,
      viewportWidth,
      viewportHeight,
      host: parsed?.host ?? '',
      origin: parsed?.origin ?? '',
      spaceId: this.activeSpaceId,
      spaceName: space?.name || 'Space',
      isWeb,
      vaultStatus: this.vault.getStatus(),
      matches: isWeb && active ? this.vault.matchForSite(active.url, active.spaceId) : [],
      pendingSave: pendingRec?.prompt ?? null,
      unlockError
    })
  }

  private positionPasswordSaveBanner(targetView?: WebContentsView | null): void {
    const view = targetView ?? this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [width] = this.window.getContentSize()
    const rightSidebarReserve = this.sidebarOpen ? this.sidebarWidth + FRAME_GAP : 0
    const x = Math.max(16, width - rightSidebarReserve - PASSWORD_BANNER_WIDTH - 24)
    const y = this.getHeaderHeight() + 12
    view.setBorderRadius(18)
    view.setBounds({ x, y, width: PASSWORD_BANNER_WIDTH, height: PASSWORD_BANNER_HEIGHT })
  }

  private showPasswordSaveBanner(prompt: PendingPasswordSave): void {
    const space = this.spaces.get(prompt.spaceId)
    this.openOverlay((view) => {
      this.positionPasswordSaveBanner(view)
      this.mountOverlayTop('password-save-banner', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'password-save-banner',
        theme: this.settings.get().theme,
        pendingSave: prompt,
        spaceName: space?.name || 'Space'
      })
    })
  }

  handlePagePasswordSubmitted(
    sender: WebContents,
    payload: { url?: string; title?: string; username?: string; password?: string }
  ): void {
    if (this.isIncognito || !this.settings.get().browser.passwordAutofillEnabled) return
    const tabId = this.findTabIdByWebContents(sender)
    if (!tabId) return
    const managed = this.tabs.get(tabId)
    if (!managed || managed.info.isInternal) return

    const password = String(payload.password ?? '')
    if (!password) return
    const username = String(payload.username ?? '').trim()
    const targetUrl = payload.url && /^https?:\/\//i.test(payload.url) ? payload.url : managed.info.url

    const inspection = this.vault.inspectSubmission(targetUrl, username, password, managed.info.spaceId)
    if (inspection.kind === 'ignore') return

    const prompt: PendingPasswordSave = {
      promptId: `pw-prompt-${this.passwordPromptSeq++}`,
      tabId,
      spaceId: managed.info.spaceId,
      origin: inspection.origin,
      host: inspection.host,
      title: (payload.title || managed.info.title || inspection.host).trim(),
      username,
      isUpdate: inspection.kind === 'update',
      existingId: inspection.existingId,
      createdAt: Date.now()
    }

    this.pendingPasswordSaves.set(tabId, { prompt, password })
    this.broadcastState(true)

    if (tabId === this.activeTabId && !this.spacesOverviewOpen) {
      this.showPasswordSaveBanner(prompt)
    }
  }

  handlePagePasswordOpenPopover(
    sender: WebContents,
    rect?: { x: number; y: number; width: number; height: number }
  ): void {
    const tabId = this.findTabIdByWebContents(sender)
    if (!tabId || tabId !== this.activeTabId) return
    const managed = this.tabs.get(tabId)
    if (!managed?.view) return
    const bounds = managed.view.getBounds()
    const anchorX = rect ? bounds.x + rect.x : bounds.x + Math.round(bounds.width * 0.5)
    const anchorY = rect ? bounds.y + rect.y + rect.height : this.getHeaderHeight()
    this.showPasswordsPopover(anchorX, anchorY, undefined, 'left')
  }

  handlePagePasswordInputFocus(
    sender: WebContents,
    payload: {
      fieldType?: 'username' | 'password'
      query?: string
      rect?: { x: number; y: number; width: number; height: number }
    }
  ): void {
    if (Date.now() < this.suppressAutofillPopupUntil) return
    if (this.settings.get().browser.passwordAutofillEnabled === false) return
    if (this.spacesOverviewOpen) return
    if (this.overlayMode !== 'hidden' && this.overlayMode !== 'password-autofill-dropdown') {
      return
    }
    const tabId = this.findTabIdByWebContents(sender)
    if (!tabId || tabId !== this.activeTabId) return
    const managed = this.tabs.get(tabId)
    if (!managed || managed.info.isInternal || !managed.view || !payload.rect) return

    const parsed = normalizeOriginAndHost(managed.info.url)
    if (!parsed) return

    const fieldType: 'username' | 'password' = payload.fieldType === 'password' ? 'password' : 'username'
    const query = String(payload.query ?? '').trim()
    const vaultLocked = this.vault.isLocked()

    let matches: PasswordEntrySummary[] = []
    if (vaultLocked) {
      if (!this.vault.hasEntriesForSite(managed.info.url, managed.info.spaceId)) {
        if (this.overlayMode === 'password-autofill-dropdown') this.hideOverlay()
        return
      }
    } else {
      const siteMatches = this.vault.matchForSite(managed.info.url, managed.info.spaceId)
      if (fieldType === 'username' && query) {
        const ql = query.toLowerCase()
        matches = siteMatches.filter(
          (m) =>
            m.username.toLowerCase().includes(ql) ||
            m.title.toLowerCase().includes(ql) ||
            m.origin.toLowerCase().includes(ql)
        )
      } else {
        matches = siteMatches
      }
      if (matches.length === 0) {
        if (this.overlayMode === 'password-autofill-dropdown') this.hideOverlay()
        return
      }
    }

    const bounds = managed.view.getBounds()
    const [winW, winH] = this.window.getContentSize()
    const width = Math.max(304, Math.min(372, Math.round(payload.rect.width)))
    const estHeight = vaultLocked
      ? 122
      : Math.min(346, 34 + Math.min(matches.length, 5) * 52 + 38 + 14)

    const x = Math.max(12, Math.min(winW - width - 12, Math.round(bounds.x + payload.rect.x)))
    let y = Math.round(bounds.y + payload.rect.y + payload.rect.height + 6)
    if (y + estHeight > winH - 12) {
      y = Math.max(this.getHeaderHeight() + 6, Math.round(bounds.y + payload.rect.y - estHeight - 6))
    }

    this.autofillDropdownState = {
      tabId,
      fieldType,
      query,
      selectedIndex: -1,
      rect: payload.rect,
      matches,
      vaultLocked,
      host: parsed.host,
      origin: parsed.origin
    }

    // Non-focus-stealing bounded overlay right under the focused login input (just like Chrome)
    this.openOverlay((view) => {
      view.setBorderRadius(16)
      view.setBounds({ x, y, width, height: estHeight })
      this.mountOverlayTop('password-autofill-dropdown', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'password-autofill-dropdown',
        theme: this.settings.get().theme,
        host: parsed.host,
        origin: parsed.origin,
        fieldType,
        query,
        selectedIndex: -1,
        vaultLocked,
        matches
      })
    })
  }

  handlePagePasswordInputBlur(sender: WebContents): void {
    if (this.overlayMode !== 'password-autofill-dropdown') return
    const tabId = this.findTabIdByWebContents(sender)
    if (!tabId || tabId !== this.activeTabId) return
    // If user clicked inside our autofill dropdown view, keep it alive so the click fires cleanly!
    if (
      this._overlayView &&
      !this._overlayView.webContents.isDestroyed() &&
      this._overlayView.webContents.isFocused()
    ) {
      return
    }
    this.hideOverlay()
  }

  handlePagePasswordInputKey(
    sender: WebContents,
    key: 'ArrowDown' | 'ArrowUp' | 'Enter' | 'Escape'
  ): void {
    if (this.overlayMode !== 'password-autofill-dropdown' || !this.autofillDropdownState) return
    const tabId = this.findTabIdByWebContents(sender)
    if (!tabId || tabId !== this.autofillDropdownState.tabId) return
    if (key === 'Escape') {
      this.hideOverlay()
      return
    }
    const st = this.autofillDropdownState
    if (st.vaultLocked || st.matches.length === 0) return

    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const nextIdx =
        key === 'ArrowDown'
          ? (st.selectedIndex + 1) % st.matches.length
          : st.selectedIndex <= 0
            ? st.matches.length - 1
            : st.selectedIndex - 1
      st.selectedIndex = nextIdx
      if (this._overlayView && !this._overlayView.webContents.isDestroyed()) {
        this._overlayView.webContents.send(IPC.OVERLAY_UPDATE, {
          mode: 'password-autofill-dropdown',
          theme: this.settings.get().theme,
          host: st.host,
          origin: st.origin,
          fieldType: st.fieldType,
          query: st.query,
          selectedIndex: nextIdx,
          vaultLocked: false,
          matches: st.matches
        })
      }
      return
    }

    if (key === 'Enter' && st.selectedIndex >= 0 && st.matches[st.selectedIndex]) {
      const chosen = st.matches[st.selectedIndex]
      this.hideOverlay()
      this.fillPasswordIntoActiveTab(chosen.id, chosen.hasTotp)
    }
  }

  fillPasswordIntoActiveTab(entryId: string, includeTotp = false): boolean {
    if (!this.activeTabId) return false
    const managed = this.tabs.get(this.activeTabId)
    if (!managed || managed.info.isInternal || !managed.view || managed.view.webContents.isDestroyed()) {
      return false
    }
    if (this.vault.isLocked()) {
      this.sendToast('密码库已锁定，请先输入主密码解锁', 'warn')
      return false
    }
    const cred = this.vault.getCredentialForAutofill(entryId, managed.info.url)
    if (!cred) {
      this.sendToast('该账号与当前站点域名不匹配，已拒绝填充', 'warn')
      return false
    }
    managed.view.webContents.send(IPC.PAGE_PASSWORD_FILL, {
      username: cred.username,
      password: cred.password,
      totpCode: includeTotp ? cred.totpCode : undefined
    })
    if (includeTotp && cred.totpCode) {
      clipboard.writeText(cred.totpCode)
      this.sendToast('已填充账号密码及 2FA 验证码（已复制验证码）', 'success')
    } else {
      this.sendToast('已自动填充账号密码', 'success')
    }
    return true
  }

  fillGeneratedPasswordIntoActiveTab(length = 16): string | null {
    if (!this.activeTabId) return null
    const managed = this.tabs.get(this.activeTabId)
    const pwd = generateStrongPassword({ length })
    clipboard.writeText(pwd)
    if (managed && !managed.info.isInternal && managed.view && !managed.view.webContents.isDestroyed()) {
      managed.view.webContents.send(IPC.PAGE_PASSWORD_FILL, { generatedPassword: pwd })
      this.sendToast('已生成 16 位强密码并填入输入框（同时已复制）', 'success')
    } else {
      this.sendToast('已生成强密码并复制到剪贴板', 'success')
    }
    return pwd
  }

  private savePendingPassword(promptId: string, usernameOverride: string, spaceOnly: boolean): void {
    let foundTabId: string | null = null
    let foundRec: { prompt: PendingPasswordSave; password: string } | null = null
    for (const [tid, rec] of this.pendingPasswordSaves.entries()) {
      if (rec.prompt.promptId === promptId) {
        foundTabId = tid
        foundRec = rec
        break
      }
    }
    if (!foundTabId || !foundRec) return

    if (this.vault.isLocked()) {
      this.showPasswordsPopover(undefined, undefined, '请先解锁密码库再保存密码')
      return
    }

    const saved = this.vault.upsertEntry({
      id: foundRec.prompt.existingId,
      origin: foundRec.prompt.origin,
      title: foundRec.prompt.title,
      username: usernameOverride.trim() || foundRec.prompt.username,
      password: foundRec.password,
      spaceId: spaceOnly || this.spaces.get(foundRec.prompt.spaceId)?.isolated ? foundRec.prompt.spaceId : undefined
    })

    if (saved) {
      this.pendingPasswordSaves.delete(foundTabId)
      if (this.overlayMode === 'password-save-banner') {
        this.hideOverlay()
      } else if (this.overlayMode === 'passwords-popover') {
        this.pushPasswordsPopoverPayload()
      }
      this.broadcastState(true)
      this.sendToast(
        foundRec.prompt.isUpdate
          ? `已更新 ${foundRec.prompt.host} 的密码`
          : `已加密保存 ${foundRec.prompt.host} 的账号密码`,
        'success'
      )
    }
  }

  private dismissPendingPassword(promptId: string, addNeverSave = false): void {
    for (const [tid, rec] of this.pendingPasswordSaves.entries()) {
      if (rec.prompt.promptId === promptId) {
        if (addNeverSave) {
          this.vault.addNeverSaveHost(rec.prompt.host)
          this.sendToast(`将不再提示保存 ${rec.prompt.host} 的密码`, 'info')
        }
        this.pendingPasswordSaves.delete(tid)
        break
      }
    }
    if (this.overlayMode === 'password-save-banner') {
      this.hideOverlay()
    } else if (this.overlayMode === 'passwords-popover') {
      this.pushPasswordsPopoverPayload()
    }
    this.broadcastState(true)
  }

  handleOverlayPopoverAction(action: OverlayPopoverAction): void {
    switch (action.type) {
      case 'bookmark-open':
        this.hideOverlay()
        if (action.newTab || !this.activeTabId) {
          this.createTab(action.url, true)
        } else {
          this.navigate(this.activeTabId, action.url)
        }
        break
      case 'bookmark-save': {
        if (this.overlayMode !== 'bookmarks-popover') break
        const title = typeof action.title === 'string' ? action.title.trim().slice(0, 256) : ''
        const folder = typeof action.folder === 'string' ? action.folder.trim().slice(0, 100) : ''
        if (!title || !folder) break
        if (action.id !== undefined) {
          const target = this.data.listBookmarks().find(item => item.id === action.id)
          if (this.editingBookmark || !target || target.url !== action.url) break
          this.data.updateBookmark(target.id, { title, folder })
        } else {
          const tab = this.activeTabId ? this.tabs.get(this.activeTabId)?.info : undefined
          if (!this.editingBookmark || !tab || tab.url !== action.url || !/^https?:\/\//i.test(tab.url)) break
          const item = this.data.listBookmarks().find(b => b.url === tab.url)
          if (item) this.data.updateBookmark(item.id, { title, folder })
          else this.data.toggleBookmark(tab.url, title, tab.favicon, folder)
        }
        this.hideOverlay()
        this.broadcastBookmarks()
        this.onBroadcastGlobal?.(other => {
          if (other !== this) other.broadcastBookmarks()
        })
        break
      }
      case 'bookmark-toggle-current':
        this.toggleBookmarkForActiveTab()
        break
      case 'bookmark-remove':
        this.hideOverlay()
        this.removeBookmarkWithUndo(action.id)
        this.broadcastBookmarks()
        break
      case 'bookmark-open-page':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://bookmarks')
        break
      case 'download-pause-toggle':
        this.data.togglePauseDownload(action.id)
        this.broadcastDownloads()
        break
      case 'download-cancel':
        this.data.cancelDownload(action.id)
        this.broadcastDownloads()
        this.broadcastState()
        break
      case 'download-open-file':
        this.hideOverlay()
        this.data.openDownloadedFile(action.savePath)
        break
      case 'download-show-folder':
        this.hideOverlay()
        this.data.showDownloadInFolder(action.savePath)
        break
      case 'download-clear-finished':
        this.data.clearFinishedDownloads()
        this.broadcastDownloads()
        this.broadcastState()
        break
      case 'download-open-dir':
        this.hideOverlay()
        this.data.openDownloadsFolder()
        break
      case 'download-open-page':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://downloads')
        break
      case 'history-open':
        this.hideOverlay()
        if (action.newTab || !this.activeTabId) {
          this.createTab(action.url, true)
        } else {
          this.navigate(this.activeTabId, action.url)
        }
        break
      case 'history-remove':
        this.data.removeHistory(action.id)
        if (this.overlayMode === 'history-popover') {
          this.pushHistoryPopoverPayload()
        }
        break
      case 'history-open-page':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://history')
        break
      case 'zoom':
        this.zoomTab(action.direction)
        break
      case 'print':
        this.hideOverlay()
        this.printPage()
        break
      case 'fullscreen':
        this.hideOverlay()
        this.toggleFullScreen()
        break
      case 'open-devtools':
        this.hideOverlay()
        if (action.dock) {
          this.setDevTools({ open: true, dock: action.dock })
        } else {
          this.openDevTools()
        }
        break
      case 'open-native-devtools':
        this.hideOverlay()
        this.openNativeDevTools()
        break
      case 'open-studio':
        this.showStudioPopover()
        break
      case 'open-command':
        this.showCommandPalette()
        break
      case 'open-memory':
        this.showMemoryPopover()
        break
      case 'ui-level':
        this.updateGlassLevel(action.field, action.value)
        break
      case 'ui-patch': {
        const cur = this.settings.get()
        const nextUi = {
          ...cur.ui,
          ...action.patch
        }
        if (nextUi.headerMode === 'single' || nextUi.headerMode === 'dual') {
          this.lastTopHeaderMode = nextUi.headerMode
        }
        const nextLayout: LayoutMode = nextUi.headerMode === 'vertical' ? 'vertical' : 'top'
        this.settings.save({
          ...cur,
          layout: nextLayout,
          ui: nextUi
        })
        this.broadcastSettings()
        break
      }
      case 'ui-set-bookmarks-bar': {
        const cur = this.settings.get()
        this.settings.save({
          ...cur,
          browser: {
            ...cur.browser,
            showBookmarksBar: Boolean(action.show)
          }
        })
        this.broadcastSettings()
        break
      }
      case 'ui-apply-preset': {
        const cur = this.settings.get()
        const builtin = BUILTIN_UI_PRESETS.find((p) => p.id === action.presetId)
        const custom = cur.ui.customPresets.find((p) => p.id === action.presetId)
        const target = builtin ?? custom
        if (!target) break
        const { showBookmarksBar, ...uiRest } = target.config
        if (uiRest.headerMode === 'single' || uiRest.headerMode === 'dual') {
          this.lastTopHeaderMode = uiRest.headerMode
        }
        const nextLayout: LayoutMode = uiRest.headerMode === 'vertical' ? 'vertical' : 'top'
        this.settings.save({
          ...cur,
          layout: nextLayout,
          browser: {
            ...cur.browser,
            showBookmarksBar
          },
          ui: {
            ...uiRest,
            customPresets: cur.ui.customPresets
          }
        })
        this.broadcastSettings()
        this.sendToast(`已切换布局方案：${target.name}`, 'success')
        break
      }
      case 'ui-save-preset': {
        const cur = this.settings.get()
        const trimmed = action.name.trim().slice(0, 28)
        if (!trimmed) break
        const { customPresets, ...currentConfig } = cur.ui
        const newPreset: CustomUiPreset = {
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: trimmed,
          createdAt: Date.now(),
          config: {
            ...currentConfig,
            showBookmarksBar: cur.browser.showBookmarksBar
          }
        }
        const nextPresets = [newPreset, ...customPresets].slice(0, 12)
        this.settings.save({
          ...cur,
          ui: {
            ...cur.ui,
            customPresets: nextPresets
          }
        })
        this.broadcastSettings()
        this.sendToast(`已保存自定义预设「${trimmed}」`, 'success')
        break
      }
      case 'ui-delete-preset': {
        const cur = this.settings.get()
        const nextPresets = cur.ui.customPresets.filter((p) => p.id !== action.presetId)
        this.settings.save({
          ...cur,
          ui: {
            ...cur.ui,
            customPresets: nextPresets
          }
        })
        this.broadcastSettings()
        break
      }
      case 'ui-reset': {
        const cur = this.settings.get()
        this.lastTopHeaderMode = 'single'
        this.settings.save({
          ...cur,
          layout: 'top',
          browser: {
            ...cur.browser,
            showBookmarksBar: false
          },
          ui: {
            ...DEFAULT_UI_CUSTOMIZATION,
            customPresets: cur.ui.customPresets
          }
        })
        this.broadcastSettings()
        this.sendToast('已恢复默认界面布局（方案 A）', 'info')
        break
      }
      case 'toggle-immersive':
        this.toggleImmersive(action.host)
        break
      case 'copy-current-url': {
        const url = this.tabs.get(this.activeTabId ?? '')?.info.url
        this.hideOverlay()
        if (url) {
          clipboard.writeText(url)
          this.sendToast('网址已复制', 'success')
        }
        break
      }
      case 'toggle-reader':
        this.hideOverlay()
        void this.toggleReaderMode()
        break
      case 'toggle-translate':
        this.hideOverlay()
        void this.toggleBilingualTranslate()
        break
      case 'toggle-split': {
        this.hideOverlay()
        const sp = this.spaces.get(this.activeSpaceId)
        if (sp?.splitTabId) this.closeSplitView()
        else this.setSplitView({})
        break
      }
      case 'quit-app':
        this.hideOverlay()
        app.quit()
        break
      case 'memory-hibernate-tab':
        this.hibernateTab(action.tabId, true)
        this.pushMemoryPopoverPayload()
        break
      case 'memory-wake-tab':
        this.hideOverlay()
        this.switchTab(action.tabId)
        break
      case 'memory-boost-all':
        void this.boostMemory()
        break
      case 'memory-refresh':
        this.pushMemoryPopoverPayload()
        break
      case 'memory-open-settings':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://settings')
        break
      case 'tabs-switch':
        this.hideOverlay()
        this.switchTab(action.tabId)
        break
      case 'tabs-close':
        this.closeTab(action.tabId)
        if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
        break
      case 'tabs-hibernate':
        this.hibernateTab(action.tabId, true)
        if (this.overlayMode === 'tabs-popover') this.pushTabsPopoverPayload()
        break
      case 'tabs-auto-group':
        this.autoGroupTabsByDomain()
        break
      case 'tabs-deduplicate':
        this.deduplicateTabs()
        break
      case 'tabs-new-group':
        this.createTabGroup(this.activeTabId ?? undefined, undefined, undefined, {
          x: this.lastPopoverAnchor.x,
          y: this.lastPopoverAnchor.y
        })
        break
      case 'group-update':
        this.updateTabGroup(action.groupId, { name: action.name, color: action.color })
        break
      case 'group-toggle-collapse':
        this.toggleTabGroupCollapsed(action.groupId)
        break
      case 'group-new-tab':
        this.hideOverlay()
        this.createTabInGroup(action.groupId)
        break
      case 'group-hibernate':
        this.hideOverlay()
        this.hibernateTabGroup(action.groupId)
        break
      case 'group-ungroup':
        this.ungroupTabs(action.groupId)
        break
      case 'group-close':
        this.closeTabGroup(action.groupId)
        break
      case 'passwords-open-page':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://passwords')
        break
      case 'password-fill': {
        this.suppressAutofillPopupUntil = Date.now() + 750
        this.hideOverlay()
        this.fillPasswordIntoActiveTab(action.id, Boolean(action.includeTotp))
        const activeView = this.activeTabId ? this.tabs.get(this.activeTabId)?.view : null
        if (activeView && !activeView.webContents.isDestroyed()) {
          activeView.webContents.focus()
        }
        break
      }
      case 'password-copy-username': {
        const entry = this.vault.listEntries().find((e) => e.id === action.id)
        if (entry?.username) {
          clipboard.writeText(entry.username)
          this.sendToast('账号已复制到剪贴板', 'success')
        }
        break
      }
      case 'password-copy-password': {
        const revealed = this.vault.revealSecret(action.id)
        if (revealed?.password) {
          clipboard.writeText(revealed.password)
          this.sendToast('密码已复制到剪贴板', 'success')
        } else {
          this.sendToast('请先解锁密码库', 'warn')
        }
        break
      }
      case 'password-copy-totp': {
        const totp = this.vault.getTotpCode(action.id)
        if (totp) {
          clipboard.writeText(totp.code)
          this.sendToast(`2FA 验证码 ${totp.code} 已复制（剩余 ${totp.remainingSeconds}s）`, 'success')
        }
        break
      }
      case 'password-fill-generated':
        this.suppressAutofillPopupUntil = Date.now() + 750
        this.hideOverlay()
        this.fillGeneratedPasswordIntoActiveTab(action.length ?? 16)
        break
      case 'password-save-pending':
        this.savePendingPassword(action.promptId, action.username, action.spaceOnly)
        break
      case 'password-never-save':
        this.dismissPendingPassword(action.promptId, true)
        break
      case 'password-dismiss-pending':
        this.dismissPendingPassword(action.promptId, false)
        break
      case 'password-unlock': {
        const res = this.vault.unlock(action.masterPassword)
        if (res.ok) {
          this.sendToast('密码库已解锁', 'success')
          this.pushPasswordsPopoverPayload()
        } else {
          this.pushPasswordsPopoverPayload(res.error || '主密码错误')
        }
        break
      }
      case 'password-lock':
        this.vault.lock()
        this.sendToast('密码库已锁定', 'info')
        if (this.overlayMode === 'passwords-popover') {
          this.pushPasswordsPopoverPayload()
        }
        break
      case 'password-open-unlock': {
        const st = this.autofillDropdownState
        const activeView = this.activeTabId ? this.tabs.get(this.activeTabId)?.view : null
        if (st && activeView) {
          const b = activeView.getBounds()
          this.showPasswordsPopover(b.x + st.rect.x, b.y + st.rect.y + st.rect.height, undefined, 'left')
        } else {
          this.showPasswordsPopover()
        }
        break
      }
      case 'omnibox-select': {
        this.hideOverlay()
        const item = action.item
        if (item.kind === 'calculation') {
          if (!Number.isFinite(Number(item.title))) break
          clipboard.writeText(item.title)
          this.sendToast('已复制计算结果', 'success')
        } else if (item.kind === 'ask') {
          if (item.subtitle) void this.submitOmnibox('/ask ' + item.subtitle)
        } else if (item.kind === 'tab' && item.tabId && this.tabs.has(item.tabId)) {
          this.switchTab(item.tabId)
        } else if (item.url) {
          if (this.activeTabId) {
            this.navigate(this.activeTabId, item.url)
          } else {
            this.createTab(item.url, true)
          }
        }
        break
      }
      case 'site-permission-set':
        this.permissions.setDecision(action.origin, action.permission, action.decision)
        void this.pushSiteInfoPopoverPayload()
        this.sendToast(
          `已更新 ${PERMISSION_LABELS[action.permission]} 权限为「${
            action.decision === 'allow' ? '允许' : action.decision === 'block' ? '禁止' : '每次询问'
          }」`,
          'info'
        )
        break
      case 'site-clear-data':
        void this.clearSiteDataForOrigin(action.origin)
        break
      case 'permission-respond':
        this.respondToPermission(action.requestId, action.decision)
        break
      case 'media-toggle-play':
        void this.toggleMediaPlay(action.tabId)
        break
      case 'media-toggle-mute':
        this.toggleMuteTab(action.tabId)
        if (this.overlayMode === 'media-popover') this.pushMediaPopoverPayload()
        break
      case 'media-toggle-pip':
        this.hideOverlay()
        void this.togglePictureInPicture(action.tabId)
        break
      case 'media-focus-tab':
        this.hideOverlay()
        this.switchTab(action.tabId)
        break
      case 'window-new':
        this.hideOverlay()
        void this.openNewWindow(Boolean(action.incognito))
        break
      case 'bookmarks-bar-toggle':
        this.hideOverlay()
        this.toggleBookmarksBar()
        break
      case 'page-save-as':
        this.hideOverlay()
        void this.savePageAs()
        break
      case 'page-export-pdf':
        this.hideOverlay()
        void this.exportPageToPdf()
        break
      case 'page-view-source':
        this.hideOverlay()
        this.viewPageSource()
        break
      case 'extensions-open-page':
        this.hideOverlay()
        this.openOrFocusInternal('lucent://extensions')
        break
      case 'extension-open-popup':
        this.hideOverlay()
        this.openExtensionPopup(action.extensionId)
        break
    }
  }

  // ==================== Chrome Native Features (1-12) ====================
  async openNewWindow(incognito = false, initialUrl?: string): Promise<void> {
    if (this.onCreateWindow) {
      await this.onCreateWindow({ incognito, initialUrl })
    }
  }

  toggleBookmarksBar(): boolean {
    const cur = this.settings.get()
    const nextVal = !cur.browser.showBookmarksBar
    this.settings.save({
      ...cur,
      browser: { ...cur.browser, showBookmarksBar: nextVal }
    })
    this.broadcastSettings()
    this.sendToast(nextVal ? '已显示常驻书签栏 (Ctrl+Shift+B)' : '已隐藏书签栏', 'info')
    return nextVal
  }

  reorderTab(
    tabId: string,
    targetTabId: string,
    position: 'before' | 'after' = 'before',
    targetGroupId?: string | null
  ): void {
    if (tabId === targetTabId) return
    const src = this.tabs.get(tabId)
    const dst = this.tabs.get(targetTabId)
    if (!src || !dst || src.info.spaceId !== dst.info.spaceId) return

    if (targetGroupId !== undefined) {
      src.info.groupId = targetGroupId && this.tabGroups.has(targetGroupId) ? targetGroupId : undefined
      if (src.info.groupId) src.info.isPinned = false
    } else if (!src.info.isPinned && !dst.info.isPinned) {
      src.info.groupId = dst.info.groupId
    }

    const fromIdx = this.tabOrder.indexOf(tabId)
    if (fromIdx === -1) return
    this.tabOrder.splice(fromIdx, 1)

    const toIdx = this.tabOrder.indexOf(targetTabId)
    if (toIdx === -1) {
      this.tabOrder.push(tabId)
    } else {
      const insertAt = position === 'after' ? toIdx + 1 : toIdx
      this.tabOrder.splice(insertAt, 0, tabId)
    }

    this.pruneEmptyGroups()
    this.normalizeTabOrder()
    this.broadcastState(true)
  }

  async detachTabToNewWindow(tabId: string): Promise<void> {
    const managed = this.tabs.get(tabId)
    if (!managed || !this.onCreateWindow) return
    const url = managed.info.url || 'lucent://newtab'
    await this.onCreateWindow({ incognito: this.isIncognito, initialUrl: url })
    const spaceTabs = this.tabOrder.filter(
      (id) => this.tabs.get(id)?.info.spaceId === managed.info.spaceId
    )
    if (spaceTabs.length > 1) {
      this.closeTab(tabId)
    }
  }

  cycleTab(direction: 1 | -1): void {
    const spaceTabs = this.tabOrder.filter(
      (id) => this.tabs.get(id)?.info.spaceId === this.activeSpaceId
    )
    if (spaceTabs.length <= 1) return
    const curIdx = this.activeTabId ? spaceTabs.indexOf(this.activeTabId) : 0
    const nextIdx = (curIdx + direction + spaceTabs.length) % spaceTabs.length
    this.switchTab(spaceTabs[nextIdx])
  }

  switchTabByIndex(oneBasedIndex: number): void {
    const spaceTabs = this.tabOrder.filter(
      (id) => this.tabs.get(id)?.info.spaceId === this.activeSpaceId
    )
    if (spaceTabs.length === 0) return
    const targetId =
      oneBasedIndex >= 9
        ? spaceTabs[spaceTabs.length - 1]
        : spaceTabs[Math.max(0, Math.min(spaceTabs.length - 1, oneBasedIndex - 1))]
    if (targetId) this.switchTab(targetId)
  }

  async newTabMatches(tabId: string, raw: string, phase: SearchPhase): Promise<NewTabMatch[]> {
    this.newTabRequest?.abort()
    this.newTabRequest = undefined
    if (phase === 'cancel' || tabId !== this.activeTabId) return []
    const current = this.tabs.get(tabId)
    const query = raw.trim()
    if (current?.info.url !== 'lucent://newtab' || !query || query.length > 2048 || /^\/ask(?:\s|$)/i.test(query)) return []
    if (phase === 'online') {
      if (this.isIncognito) return []
      const controller = new AbortController()
      this.newTabRequest = controller
      try {
        return await this.searchRecommendations(query, current, controller.signal)
      } finally {
        if (this.newTabRequest === controller) this.newTabRequest = undefined
      }
    }
    const normalized = normalizeUrlInput(query)
    if (normalized) this.warmNavigation(normalized)
    const settings = this.settings.get()
    const tabs = this.isIncognito ? [] : Array.from(this.tabs.values(), t => t.info).filter(t =>
      t.id !== tabId && !t.isInternal && t.spaceId === current.info.spaceId &&
      t.containerId === current.info.containerId
    )
    return localMatches(query, {
      engine: settings.searchEngine,
      bookmarks: this.data.listBookmarks(),
      history: !this.isIncognito && settings.browser.recordHistory ? this.data.listHistory() : [],
      tabs
    })
  }

  private async searchRecommendations(query: string, tab: ManagedTab, signal?: AbortSignal): Promise<NewTabMatch[]> {
    if (this.isIncognito || this.isAutomatedTestMode() || this.disposed) return []
    const url = suggestionUrl(query, this.settings.get().searchEngine)
    if (!url || this.isAiTaskSpace(tab.info.spaceId)) return []
    const config = tab.info.containerId ? undefined : this.spaces.get(tab.info.spaceId)?.proxyConfig
    const partition = this.pagePartition(tab)
    const timeout = AbortSignal.timeout(650)
    try {
      // A restored proxy space may start on an internal page before its first web view exists.
      if (!this.wiredPartitions.has(partition)) {
        this.ensurePartitionWired(partition)
        if (config && config.mode !== 'inherit') await applySpaceProxyOverride(partition, config)
      }
      const session = readySession(partition, config)
      if (!session || signal?.aborted || timeout.aborted || this.disposed) return []
      const response = await session.fetch(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        credentials: 'omit', cache: 'no-store', redirect: 'error'
      })
      if (!response.ok) return []
      const data: unknown = await response.json()
      return signal?.aborted || timeout.aborted ? [] : suggestedTerms(data, query)
    } catch {
      // Offline, cancelled, timed out, or an invalid provider response. Keep local matches.
      return []
    }
  }

  // #1 Omnibox Autocomplete (Tabs + Bookmarks + History + Internal + Live Search Suggest)
  async getOmniboxSuggestions(rawQuery: string): Promise<OmniboxSuggestion[]> {
    const q = rawQuery.trim()
    if (q.length > 2048) return []
    const ql = q.toLowerCase()
    const results: OmniboxSuggestion[] = []
    const calculation = addressCalculation(q)
    const seenUrls = new Set<string>()
    const engine = this.settings.get().searchEngine

    if (q) {
      const normalized = normalizeUrlInput(q)
      if (normalized) {
        this.warmNavigation(normalized)
        results.push({
          id: `sug-url-${normalized}`,
          kind: normalized.startsWith('lucent://') ? 'internal' : 'url',
          title: normalized,
          subtitle: '直接访问此网址',
          url: normalized
        })
        seenUrls.add(normalized)
      }
      if (!q.startsWith('lucent://')) {
        results.push({
          id: `sug-search-direct`,
          kind: 'search',
          title: q,
          subtitle: `使用 ${engine === 'google' ? 'Google' : engine === 'baidu' ? '百度' : 'Bing'} 搜索`,
          url: buildSearchUrl(q, engine)
        })
      }
    }

    // Internal built-in pages matching lucent://
    const internalPages = [
      { url: 'lucent://passwords', title: '加密密码库' },
      { url: 'lucent://extensions', title: 'Chrome 扩展程序' },
      { url: 'lucent://bookmarks', title: '书签管理' },
      { url: 'lucent://history', title: '历史记录' },
      { url: 'lucent://downloads', title: '下载内容' },
      { url: 'lucent://settings', title: '浏览器设置' }
    ]
    if (ql.includes('lucent') || ql.includes('密码') || ql.includes('扩展') || ql.includes('设置')) {
      for (const p of internalPages) {
        if (
          (!ql || p.url.includes(ql) || p.title.toLowerCase().includes(ql)) &&
          !seenUrls.has(p.url)
        ) {
          results.push({
            id: `sug-int-${p.url}`,
            kind: 'internal',
            title: p.title,
            subtitle: p.url,
            url: p.url
          })
          seenUrls.add(p.url)
        }
      }
    }

    // Open Tabs (switch-to-tab like Chrome!)
    for (const id of this.tabOrder) {
      const m = this.tabs.get(id)
      if (!m || id === this.activeTabId || m.info.isInternal) continue
      if (
        !ql ||
        m.info.title.toLowerCase().includes(ql) ||
        m.info.url.toLowerCase().includes(ql)
      ) {
        if (results.length >= 9) break
        results.push({
          id: `sug-tab-${id}`,
          kind: 'tab',
          title: m.info.title || m.info.url,
          subtitle: `切换到已打开标签 · ${m.info.url}`,
          url: m.info.url,
          tabId: id,
          favicon: m.info.favicon
        })
        seenUrls.add(m.info.url)
      }
    }

    // Bookmarks
    for (const bm of this.data.listBookmarks()) {
      if (results.length >= 10) break
      if (seenUrls.has(bm.url)) continue
      if (!ql || bm.title.toLowerCase().includes(ql) || bm.url.toLowerCase().includes(ql)) {
        results.push({
          id: `sug-bm-${bm.id}`,
          kind: 'bookmark',
          title: bm.title,
          subtitle: `${bm.folder || '默认收藏'} · ${bm.url}`,
          url: bm.url,
          favicon: bm.favicon
        })
        seenUrls.add(bm.url)
      }
    }

    // History (sorted by visitCount & recency)
    const histHits = this.isIncognito || !this.settings.get().browser.recordHistory ? [] : this.data
      .listHistory(q || undefined)
      .sort((a, b) => b.visitCount * 100000 + b.visitedAt - (a.visitCount * 100000 + a.visitedAt))
    for (const h of histHits) {
      if (results.length >= 10) break
      if (seenUrls.has(h.url)) continue
      results.push({
        id: `sug-hist-${h.id}`,
        kind: 'history',
        title: h.title,
        subtitle: h.url,
        url: h.url,
        favicon: h.favicon
      })
      seenUrls.add(h.url)
    }

    const active = this.tabs.get(this.activeTabId ?? '')
    if (active && !calculation && results.length < 9) {
      const suggestions = await this.searchRecommendations(q, active)
      for (const { title } of suggestions) {
        results.push({
          id: 'sug-web-' + title,
          kind: 'search',
          title,
          subtitle: '搜索联想建议',
          url: buildSearchUrl(title, engine)
        })
      }
    }

    const primary = results.filter(item => item.kind !== 'search')
    const searches = results.filter(item => item.kind === 'search')
    if (!q || q.startsWith('lucent://')) return [...primary, ...searches].slice(0, 9)
    const ask: OmniboxSuggestion = { id: 'ask', kind: 'ask', title: '询问 Lucent AI', subtitle: q, url: '' }
    const leading = calculation ? [calculation] : primary.slice(0, 7)
    return [...leading, ...searches.slice(0, 1), ask, ...searches.slice(1)].slice(0, 9)
  }

  showOmniboxSuggest(
    query: string,
    anchorRect: { x: number; y: number; width: number },
    items: OmniboxSuggestion[],
    selectedIndex: number
  ): void {
    if (items.length === 0) {
      if (this.overlayMode === 'omnibox-suggest') this.hideOverlay()
      return
    }
    this.omniboxAnchorRect = anchorRect
    const groups = new Set(items.map(category)).size
    const [winW, winH] = this.window.getContentSize()
    const estHeight = Math.max(48, Math.min(424, winH - anchorRect.y - 16, items.length * 44 + 12 + groups * 24))
    const w = Math.max(360, Math.min(560, Math.round(anchorRect.width)))
    const x = Math.max(12, Math.min(winW - w - 12, Math.round(anchorRect.x)))
    const y = Math.round(anchorRect.y + 6)

    this.openOverlay((view) => {
      view.setBorderRadius(18)
      view.setBounds({ x, y, width: w, height: estHeight })
      this.mountOverlayTop('omnibox-suggest', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'omnibox-suggest',
        theme: this.settings.get().theme,
        query,
        items,
        selectedIndex
      })
    })
  }

  hideOmniboxSuggest(): void {
    if (this.overlayMode === 'omnibox-suggest') {
      this.hideOverlay()
    }
  }

  // #6 Site Info Popover & Per-Origin Permissions
  showSiteInfoPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'site-info-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : Math.round(width * 0.38),
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('site-info-popover', view)
      void this.pushSiteInfoPopoverPayload()
      view.webContents.focus()
    })
  }

  private async pushSiteInfoPopoverPayload(): Promise<void> {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const active = this.activeTabId ? this.tabs.get(this.activeTabId) : null
    const url = active?.info.url || 'lucent://newtab'
    const isInternal = !active || active.info.isInternal
    const origin = normalizeOriginSafe(url) || ''
    let host = url
    let protocol = 'lucent:'
    try {
      const parsed = new URL(url)
      host = parsed.hostname || url
      protocol = parsed.protocol
    } catch {
      // Keep fallback
    }

    let cookieCount = 0
    if (!isInternal && origin && active?.view && !active.view.webContents.isDestroyed()) {
      try {
        const cookies = await active.view.webContents.session.cookies.get({ url })
        cookieCount = cookies.length
      } catch {
        cookieCount = 0
      }
    }

    const site: SiteInfoSnapshot = {
      origin,
      host,
      protocol,
      isSecure: protocol === 'https:' || isInternal,
      isInternal,
      cookieCount,
      permissions: origin
        ? this.permissions.getForOrigin(origin)
        : {
            camera: 'ask',
            microphone: 'ask',
            notifications: 'ask',
            geolocation: 'ask',
            clipboard: 'ask',
            popups: 'ask'
          }
    }

    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'site-info-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      site
    })
  }

  async clearSiteDataForOrigin(origin: string): Promise<void> {
    if (!origin) return
    const active = this.activeTabId ? this.tabs.get(this.activeTabId) : null
    const sess =
      active?.view && !active.view.webContents.isDestroyed()
        ? active.view.webContents.session
        : initBrowserSession(LUCENT_PARTITION)
    try {
      await sess.clearStorageData({ origin })
      const cookies = await sess.cookies.get({ url: origin })
      for (const c of cookies) {
        const cookieUrl = `${c.secure ? 'https' : 'http'}://${(c.domain || '').replace(/^\./, '')}${c.path || '/'}`
        await sess.cookies.remove(cookieUrl, c.name).catch(() => {})
      }
      this.sendToast(`已清除 ${new URL(origin).hostname} 的 Cookie 与站点数据`, 'success')
    } catch {
      this.sendToast('清除站点数据时遇到错误', 'warn')
    }
    if (this.overlayMode === 'site-info-popover') {
      await this.pushSiteInfoPopoverPayload()
    }
  }

  private positionPermissionPrompt(targetView?: WebContentsView | null): void {
    const view = targetView ?? this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [width] = this.window.getContentSize()
    const x = Math.max(16, Math.min(width - PERMISSION_PROMPT_WIDTH - 16, Math.round(width * 0.34)))
    const y = this.getHeaderHeight() + 10
    view.setBorderRadius(18)
    view.setBounds({ x, y, width: PERMISSION_PROMPT_WIDTH, height: PERMISSION_PROMPT_HEIGHT })
  }

  handlePermissionPrompt(
    _wc: WebContents,
    origin: string,
    permission: SitePermissionType,
    callback: (granted: boolean) => void
  ): void {
    if (this.isAutomatedTestMode()) {
      callback(false)
      return
    }
    let host = origin
    try {
      host = new URL(origin).hostname
    } catch {
      // Keep origin
    }
    const req: PendingPermissionRequest = {
      requestId: `perm-${this.permissionSeq++}`,
      origin,
      host,
      permission,
      label: PERMISSION_LABELS[permission]
    }
    this.pendingPermissions.set(req.requestId, { req, callback })
    this.openOverlay((view) => {
      this.positionPermissionPrompt(view)
      this.mountOverlayTop('permission-prompt', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'permission-prompt',
        theme: this.settings.get().theme,
        request: req
      })
    })
  }

  respondToPermission(requestId: string, decision: 'allow' | 'block' | 'allow-once'): void {
    const pending = this.pendingPermissions.get(requestId)
    if (!pending) {
      if (this.overlayMode === 'permission-prompt') this.hideOverlay()
      return
    }
    this.pendingPermissions.delete(requestId)
    if (decision === 'allow' || decision === 'block') {
      this.permissions.setDecision(pending.req.origin, pending.req.permission, decision)
    }
    try {
      pending.callback(decision === 'allow' || decision === 'allow-once')
    } catch {
      // Ignore disposed callback
    }
    if (this.overlayMode === 'permission-prompt') {
      this.hideOverlay()
    }
  }

  // #7 Save Webpage As (HTML / MHTML / PDF), Export PDF & View Source
  async savePageAs(tabId?: string): Promise<boolean> {
    const targetId = tabId ?? this.activeTabId
    if (!targetId) return false
    const managed = this.tabs.get(targetId)
    if (!managed || managed.info.isInternal || !managed.view || managed.view.webContents.isDestroyed()) {
      this.sendToast('仅外部网页支持另存为文件', 'warn')
      return false
    }
    const safeTitle = (managed.info.title || 'webpage')
      .replace(/[<>:"/\\|?*]+/g, '_')
      .trim()
      .slice(0, 64)
    const result = await dialog.showSaveDialog(this.window, {
      title: '网页另存为',
      defaultPath: join(app.getPath('downloads'), `${safeTitle || 'webpage'}.html`),
      filters: [
        { name: '完整网页 (*.html)', extensions: ['html', 'htm'] },
        { name: '单文件网页 (*.mhtml)', extensions: ['mhtml'] },
        { name: 'PDF 文档 (*.pdf)', extensions: ['pdf'] }
      ]
    })
    if (result.canceled || !result.filePath) return false
    try {
      if (/\.pdf$/i.test(result.filePath)) {
        const pdfBuf = await managed.view.webContents.printToPDF({ printBackground: true })
        writeFileSync(result.filePath, pdfBuf)
      } else if (/\.mhtml$/i.test(result.filePath)) {
        await managed.view.webContents.savePage(result.filePath, 'MHTML')
      } else {
        await managed.view.webContents.savePage(result.filePath, 'HTMLComplete')
      }
      this.sendToast(`已保存网页至 ${result.filePath}`, 'success')
      return true
    } catch (err) {
      this.sendToast(`保存失败：${err instanceof Error ? err.message : String(err)}`, 'warn')
      return false
    }
  }

  async exportPageToPdf(tabId?: string): Promise<boolean> {
    const targetId = tabId ?? this.activeTabId
    if (!targetId) return false
    const managed = this.tabs.get(targetId)
    if (!managed || managed.info.isInternal || !managed.view || managed.view.webContents.isDestroyed()) {
      this.sendToast('仅外部网页支持导出 PDF', 'warn')
      return false
    }
    const safeTitle = (managed.info.title || 'webpage')
      .replace(/[<>:"/\\|?*]+/g, '_')
      .trim()
      .slice(0, 64)
    const result = await dialog.showSaveDialog(this.window, {
      title: '导出页面为 PDF',
      defaultPath: join(app.getPath('downloads'), `${safeTitle || 'webpage'}.pdf`),
      filters: [{ name: 'PDF 文档 (*.pdf)', extensions: ['pdf'] }]
    })
    if (result.canceled || !result.filePath) return false
    try {
      const pdfBuf = await managed.view.webContents.printToPDF({ printBackground: true })
      writeFileSync(result.filePath, pdfBuf)
      this.sendToast(`已导出 PDF：${result.filePath}`, 'success')
      return true
    } catch (err) {
      this.sendToast(`导出 PDF 失败：${err instanceof Error ? err.message : String(err)}`, 'warn')
      return false
    }
  }

  viewPageSource(tabId?: string): void {
    const targetId = tabId ?? this.activeTabId
    if (!targetId) return
    const managed = this.tabs.get(targetId)
    if (!managed || managed.info.isInternal || !managed.info.url) {
      this.sendToast('内置页面无法查看网页源码', 'info')
      return
    }
    const url = managed.info.url.startsWith('view-source:')
      ? managed.info.url
      : `view-source:${managed.info.url}`
    this.createTab(url, true)
  }

  // #8 Global Media Control Popover & Picture-in-Picture (PiP)
  showMediaPopover(anchorX?: number, anchorY?: number): void {
    if (this.overlayMode === 'media-popover') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 250,
      y: typeof anchorY === 'number' ? anchorY : TOP_LAYOUT_HEADER_HEIGHT
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('media-popover', view)
      this.pushMediaPopoverPayload()
      view.webContents.focus()
    })
  }

  private pushMediaPopoverPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const items: MediaTabItem[] = []
    for (const id of this.tabOrder) {
      const m = this.tabs.get(id)
      if (!m || m.info.isInternal) continue
      if (m.info.isAudible || m.info.isMuted) {
        items.push({
          tabId: id,
          title: m.info.title || m.info.url,
          url: m.info.url,
          favicon: m.info.favicon,
          isAudible: m.info.isAudible,
          isMuted: m.info.isMuted,
          isActive: id === this.activeTabId
        })
      }
    }
    const active = this.activeTabId ? this.tabs.get(this.activeTabId)?.info : null
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'media-popover',
      theme: this.settings.get().theme,
      anchorX: this.lastPopoverAnchor.x,
      anchorY: this.lastPopoverAnchor.y,
      viewportWidth,
      viewportHeight,
      items,
      activeTabIsWeb: Boolean(active && !active.isInternal),
      activeTabId: this.activeTabId
    })
  }

  async toggleMediaPlay(tabId: string): Promise<void> {
    const wc = this.getTabWebContents(tabId)
    if (!wc) return
    try {
      await wc.executeJavaScript(
        `(() => {
          const media = Array.from(document.querySelectorAll('video, audio'));
          const playing = media.find(m => !m.paused && !m.ended);
          if (playing) { playing.pause(); return 'paused'; }
          const first = media.find(m => m.readyState >= 1) || media[0];
          if (first) { first.play().catch(() => {}); return 'playing'; }
          return 'none';
        })()`,
        true
      )
    } catch {
      // Ignore cross-origin script errors
    }
  }

  async togglePictureInPicture(tabId?: string): Promise<boolean> {
    const targetId = tabId ?? this.activeTabId
    if (!targetId) return false
    const wc = this.getTabWebContents(targetId)
    if (!wc) {
      this.sendToast('当前页面没有可画中画的视频', 'info')
      return false
    }
    try {
      const state = (await wc.executeJavaScript(
        `(async () => {
          if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
            return 'exited';
          }
          const videos = Array.from(document.querySelectorAll('video'))
            .filter(v => v.readyState >= 1 && v.videoWidth > 0 && !v.disablePictureInPicture)
            .sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
          const target = videos.find(v => !v.paused) || videos[0];
          if (!target) return 'no-video';
          await target.requestPictureInPicture();
          return 'entered';
        })()`,
        true
      )) as string
      if (state === 'entered') {
        this.sendToast('已开启画中画置顶播放', 'success')
        return true
      }
      if (state === 'exited') {
        this.sendToast('已退出画中画', 'info')
        return true
      }
      this.sendToast('未在当前页面检测到可播放的视频元素', 'info')
      return false
    } catch {
      this.sendToast('当前站点或视频不支持画中画模式', 'warn')
      return false
    }
  }

  // #9 General Form Autofill
  fillAutofillProfileIntoActiveTab(profileId: string): boolean {
    if (!this.activeTabId) return false
    const profile = this.autofill.getById(profileId)
    const wc = this.getTabWebContents(this.activeTabId)
    if (!profile || !wc) return false
    wc.send(IPC.PAGE_AUTOFILL_PROFILE, profile)
    this.sendToast(`已填充常用资料「${profile.label}」`, 'success')
    return true
  }

  // #10 Chrome Extensions
  async installExtensionViaDialog(): Promise<{
    ok: boolean
    error?: string
  }> {
    const res = await dialog.showOpenDialog(this.window, {
      title: '选择已解压的 Chrome 扩展文件夹（需包含 manifest.json）',
      properties: ['openDirectory']
    })
    if (res.canceled || !res.filePaths[0]) {
      return { ok: false }
    }
    const installRes = await this.extensions.installFromDirectory(res.filePaths[0])
    if (installRes.ok && installRes.extension) {
      this.sendToast(`已加载扩展「${installRes.extension.name}」`, 'success')
      return { ok: true }
    }
    this.sendToast(installRes.error || '加载扩展失败', 'warn')
    return { ok: false, error: installRes.error }
  }

  openExtensionPopup(extensionId: string): void {
    const url = this.extensions.getPopupUrl(extensionId)
    if (!url) {
      this.sendToast('该扩展没有定义弹窗页面', 'info')
      return
    }
    this.openPeek(url)
  }

  // ==================== Find in Page (Ctrl+F Non-Modal Overlay) ====================
  showFindBar(): void {
    if (!this.activeTabId) return
    const info = this.getTabInfo(this.activeTabId)
    if (!info || info.isInternal) return

    this.openOverlay((view) => {
      view.setBorderRadius(14)
      this.positionFindBar(view)
      this.mountOverlayTop('find', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'find',
        theme: this.settings.get().theme,
        state: this.findState
      })
      view.webContents.focus()
    })
  }

  findInPage(query: string): void {
    this.findState.query = query
    const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
    if (!wc) return

    if (!query) {
      wc.stopFindInPage('clearSelection')
      this.findState = { query: '', activeMatchOrdinal: 0, matches: 0 }
      this.pushFindState()
      return
    }
    wc.findInPage(query)
  }

  findNextInPage(forward: boolean): void {
    const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
    if (!wc || !this.findState.query) return
    wc.findInPage(this.findState.query, { forward, findNext: true })
  }

  stopFindInPage(): void {
    const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
    if (wc && !wc.isDestroyed()) {
      wc.stopFindInPage('clearSelection')
    }
    this.findState = { query: '', activeMatchOrdinal: 0, matches: 0 }
    if (this.overlayMode === 'find') {
      this.hideOverlay()
    }
  }

  private pushFindState(): void {
    const view = this._overlayView
    if (this.overlayMode !== 'find' || !view || view.webContents.isDestroyed()) return
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'find',
      theme: this.settings.get().theme,
      state: this.findState
    })
  }

  private positionFindBar(targetView?: WebContentsView | null): void {
    const view = targetView ?? this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [width] = this.window.getContentSize()
    const rightSidebarReserve = this.sidebarOpen ? this.sidebarWidth + FRAME_GAP : 0
    const x = Math.max(16, width - rightSidebarReserve - FIND_BAR_WIDTH - 24)
    const y = this.getHeaderHeight() + 12
    view.setBounds({ x, y, width: FIND_BAR_WIDTH, height: FIND_BAR_HEIGHT })
  }

  // ==================== Selection / Command / Studio Overlays ====================
  showSelectionOverlay(payload: SelectionPayload): void {
    if (payload.tabId !== this.activeTabId) return
    const active = this.tabs.get(payload.tabId)
    if (!active?.view) return

    const pageBounds = active.view.getBounds()
    const desiredX =
      pageBounds.x +
      payload.rect.x +
      Math.round(payload.rect.width / 2) -
      Math.round(OVERLAY_PILL_WIDTH / 2)
    const clampedX = Math.max(
      pageBounds.x + 8,
      Math.min(pageBounds.x + pageBounds.width - OVERLAY_PILL_WIDTH - 8, desiredX)
    )

    let desiredY = pageBounds.y + payload.rect.y - OVERLAY_PILL_HEIGHT - 10
    if (desiredY < pageBounds.y + 8) {
      desiredY = pageBounds.y + payload.rect.y + payload.rect.height + 10
    }
    const clampedY = Math.max(
      pageBounds.y + 8,
      Math.min(pageBounds.y + pageBounds.height - OVERLAY_PILL_HEIGHT - 8, desiredY)
    )

    this.openOverlay((view) => {
      view.setBorderRadius(14)
      view.setBounds({
        x: clampedX,
        y: clampedY,
        width: OVERLAY_PILL_WIDTH,
        height: OVERLAY_PILL_HEIGHT
      })

      this.mountOverlayTop('selection', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'selection',
        payload,
        theme: this.settings.get().theme
      })
    })
  }

  showCommandPalette(): void {
    if (this.overlayMode === 'command') {
      this.hideOverlay()
      return
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('command', view)
      view.webContents.send(IPC.OVERLAY_UPDATE, {
        mode: 'command',
        ...activeTabList(this.windowModel(), this.enrichTab.bind(this)),
        theme: this.settings.get().theme
      })
      view.webContents.focus()
    })
  }

  showStudioPopover(anchorX?: number): void {
    if (this.overlayMode === 'studio') {
      this.hideOverlay()
      return
    }
    const [width] = this.window.getContentSize()
    this.lastPopoverAnchor = {
      x: typeof anchorX === 'number' ? anchorX : width - 148,
      y: this.getHeaderHeight()
    }
    this.openOverlay((view) => {
      this.positionFullOverlay(view)
      this.mountOverlayTop('studio', view)
      this.pushStudioPayload()
      view.webContents.focus()
    })
  }

  private pushStudioPayload(): void {
    const view = this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const cur = this.settings.get()
    const [viewportWidth, viewportHeight] = this.window.getContentSize()
    view.webContents.send(IPC.OVERLAY_UPDATE, {
      mode: 'studio',
      theme: cur.theme,
      layout: this.layoutMode,
      sidebarOpen: this.sidebarOpen,
      showBookmarksBar: cur.browser.showBookmarksBar,
      ui: cur.ui,
      headerHeight: this.getHeaderHeight(),
      anchorX: this.lastPopoverAnchor.x,
      viewportWidth,
      viewportHeight
    })
  }

  async executeCommandPaletteAction(action: CommandPaletteAction): Promise<void> {
    const keepStudioOpen =
      this.overlayMode === 'studio' &&
      (action.type === 'set-theme' || action.type === 'toggle-layout')
    const keepAppMenuOpen =
      this.overlayMode === 'app-menu' &&
      (action.type === 'toggle-bookmark' || action.type === 'toggle-xray')

    if (!keepStudioOpen && !keepAppMenuOpen) {
      this.hideOverlay()
    }

    switch (action.type) {
      case 'switch-tab':
        this.switchTab(action.tabId)
        break
      case 'new-tab':
        this.createTab(action.url || 'lucent://newtab', true)
        break
      case 'navigate-or-search':
        this.submitOmnibox(action.input)
        break
      case 'ai-ask':
        if (!this.sidebarOpen) this.setSidebar(true)
        this.chromeView.webContents.send(IPC.CHROME_OMNIBOX_ASK, action.prompt)
        break
      case 'toggle-xray':
        if (this.activeTabId) {
          const info = this.getTabInfo(this.activeTabId)
          if (info && !info.isInternal) {
            await this.cdp.toggleXRay(this.activeTabId)
            if (keepAppMenuOpen) this.pushAppMenuPayload()
          }
        }
        break
      case 'toggle-sidebar':
        this.setSidebar(!this.sidebarOpen)
        break
      case 'toggle-layout':
        this.setLayoutMode(this.layoutMode === 'top' ? 'vertical' : 'top')
        if (keepStudioOpen) this.pushStudioPayload()
        break
      case 'toggle-rail':
        if (this.layoutMode === 'top') {
          this.setLayoutMode('vertical')
        } else {
          this.setLeftRailCollapsed(!this.leftRailCollapsed)
        }
        break
      case 'set-theme': {
        const current = this.settings.get()
        this.settings.save({ ...current, theme: action.theme })
        this.broadcastSettings()
        if (keepStudioOpen) this.pushStudioPayload()
        break
      }
      case 'open-settings':
        this.openOrFocusInternal('lucent://settings')
        break
      case 'open-history':
        this.openOrFocusInternal('lucent://history')
        break
      case 'open-bookmarks':
        this.openOrFocusInternal('lucent://bookmarks')
        break
      case 'open-downloads':
        this.openOrFocusInternal('lucent://downloads')
        break
      case 'open-passwords':
        this.openOrFocusInternal('lucent://passwords')
        break
      case 'open-extensions':
        this.openOrFocusInternal('lucent://extensions')
        break
      case 'new-window':
        void this.openNewWindow(Boolean(action.incognito))
        break
      case 'toggle-bookmarks-bar':
        this.toggleBookmarksBar()
        break
      case 'save-page':
        void this.savePageAs()
        break
      case 'export-pdf':
        void this.exportPageToPdf()
        break
      case 'view-source':
        this.viewPageSource()
        break
      case 'toggle-pip':
        void this.togglePictureInPicture()
        break
      case 'open-find':
        this.showFindBar()
        break
      case 'open-devtools':
        this.openDevTools()
        break
      case 'open-tabs-finder':
        void this.setOverviewMode('tabs')
        break
      case 'open-spaces-overview':
        void this.setSpacesOverview(true)
        break
      case 'auto-group-tabs':
        this.autoGroupTabsByDomain()
        break
      case 'reopen-closed-tab':
        this.reopenClosedTab()
        break
      case 'toggle-bookmark':
        this.toggleBookmarkForActiveTab()
        if (keepAppMenuOpen) this.pushAppMenuPayload()
        break
      case 'vision-analyze':
        if (!this.sidebarOpen) this.setSidebar(true)
        this.chromeView.webContents.send(IPC.CHROME_VISION_ANALYZE)
        break
      case 'copy-text':
        clipboard.writeText(action.text)
        if (action.toast) this.sendToast(action.toast, 'success')
        break
      case 'open-power-hub':
        this.chromeView.webContents.send(IPC.CHROME_OPEN_POWER_HUB, action.section || 'tiles')
        break
      case 'screenshot':
        this.chromeView.webContents.send(IPC.CHROME_OPEN_SCREENSHOT, action.mode)
        break
      case 'toggle-drop-shelf':
        this.chromeView.webContents.send(IPC.CHROME_TOGGLE_DROP_SHELF)
        break
      case 'toggle-read-aloud':
        this.chromeView.webContents.send(IPC.CHROME_TOGGLE_READ_ALOUD)
        break
      case 'open-mini-window': {
        const cur = this.activeTabId ? this.tabs.get(this.activeTabId) : null
        if (cur && !cur.info.isInternal) {
          this.miniWindows.openMiniWindow(cur.info.url, cur.info.title)
        } else {
          this.sendToast('请先打开一个真实网页再弹出置顶小窗', 'warn')
        }
        break
      }
      case 'archive-current-page':
        void this.archive.saveActiveTab().catch((err) => {
          this.sendToast(err instanceof Error ? err.message : String(err), 'warn')
        })
        break
      case 'toggle-focus-mode':
        if (this.focusGuard.getState().active) {
          this.focusGuard.stop()
        } else {
          this.focusGuard.start(this.focusGuard.getState().durationMinutes)
        }
        break
    }
  }

  private clearOverlayReclaimTimer(): void {
    if (this.overlayReclaimTimer) {
      clearTimeout(this.overlayReclaimTimer)
      this.overlayReclaimTimer = null
    }
  }

  async ensureOverlayView(): Promise<WebContentsView> {
    this.clearOverlayReclaimTimer()
    if (this._overlayView && !this._overlayView.webContents.isDestroyed()) {
      this._overlayView.webContents.setBackgroundThrottling(false)
      return this._overlayView
    }
    if (this.overlayLoadPromise) {
      return this.overlayLoadPromise
    }

    this.overlayLoadPromise = (async () => {
      const view = new WebContentsView({
        webPreferences: {
          preload: join(__dirname, '../preload/overlay-preload.cjs'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          backgroundThrottling: false
        }
      })
      view.setBackgroundColor('#00000000')
      view.setBounds({ x: 0, y: 0, width: 1, height: 1 })

      const devUrl = process.env['ELECTRON_RENDERER_URL']
      if (devUrl) {
        await view.webContents.loadURL(`${devUrl}/overlay.html`)
      } else {
        await view.webContents.loadFile(join(__dirname, '../renderer/overlay.html'))
      }

      this._overlayView = view
      this.overlayLoadPromise = null
      this.syncGraphicsTierToOverlay(view)
      return view
    })()

    return this.overlayLoadPromise
  }

  private openOverlay(fn: (view: WebContentsView) => void): void {
    this.previewPending = false
    const seq = ++this.overlayOpSeq
    if (this._overlayView && !this._overlayView.webContents.isDestroyed()) {
      this.clearOverlayReclaimTimer()
      this._overlayView.webContents.setBackgroundThrottling(false)
      fn(this._overlayView)
      return
    }
    void this.ensureOverlayView()
      .then((view) => {
        if (seq !== this.overlayOpSeq || view.webContents.isDestroyed() || this.window.isDestroyed()) {
          return
        }
        this.clearOverlayReclaimTimer()
        view.webContents.setBackgroundThrottling(false)
        fn(view)
      })
      .catch(() => {
        this.overlayLoadPromise = null
      })
  }

  private reclaimOverlayView(): void {
    this.overlayReclaimTimer = null
    if (this.overlayMode !== 'hidden' || !this._overlayView) return
    const view = this._overlayView
    this._overlayView = null
    try {
      this.window.contentView.removeChildView(view)
    } catch {
      // Already detached
    }
    if (!view.webContents.isDestroyed()) {
      view.webContents.close()
    }
  }

  hideOverlay(): void {
    this.previewPending = false
    this.overlayOpSeq++
    if (this.overlayMode === 'hidden') return
    if (this.overlayMode === 'find') {
      const wc = this.activeTabId ? this.getTabWebContents(this.activeTabId) : null
      if (wc && !wc.isDestroyed()) wc.stopFindInPage('clearSelection')
      this.findState = { query: '', activeMatchOrdinal: 0, matches: 0 }
    }
    this.activeContextActions.clear()
    this.activeEditingGroupId = null
    this.autofillDropdownState = null
    const wasStudio = this.overlayMode === 'studio'
    this.overlayMode = 'hidden'
    if (wasStudio) this.broadcastState(true, false)
    const view = this._overlayView
    if (view) {
      try {
        this.window.contentView.removeChildView(view)
      } catch {
        // Already removed
      }
      if (!view.webContents.isDestroyed()) {
        // Shrink transparent surface to 1x1 immediately to release GPU SwapChain VRAM
        view.setBounds({ x: 0, y: 0, width: 1, height: 1 })
        view.webContents.setBackgroundThrottling(true)
        view.webContents.send(IPC.OVERLAY_UPDATE, { mode: 'hidden' })
      }
      // Fully reclaim idle overlay renderer process after 45s of inactivity
      this.clearOverlayReclaimTimer()
      this.overlayReclaimTimer = setTimeout(() => this.reclaimOverlayView(), OVERLAY_IDLE_RECLAIM_MS)
    }
  }

  private isModalOverlayMode(): boolean {
    return (
      this.overlayMode === 'command' ||
      this.overlayMode === 'studio' ||
      this.overlayMode === 'context-menu' ||
      this.overlayMode === 'app-menu' ||
      this.overlayMode === 'bookmarks-popover' ||
      this.overlayMode === 'downloads-popover' ||
      this.overlayMode === 'history-popover' ||
      this.overlayMode === 'memory-popover' ||
      this.overlayMode === 'passwords-popover' ||
      this.overlayMode === 'site-info-popover' ||
      this.overlayMode === 'media-popover' ||
      this.overlayMode === 'tabs-popover' ||
      this.overlayMode === 'group-editor'
    )
  }

  private positionFullOverlay(targetView?: WebContentsView | null): void {
    const view = targetView ?? this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    const [width, height] = this.window.getContentSize()
    view.setBorderRadius(0)
    view.setBounds({ x: 0, y: 0, width, height })
  }

  private mountOverlayTop(mode: Exclude<OverlayMode, 'hidden'>, targetView?: WebContentsView | null): void {
    const view = targetView ?? this._overlayView
    if (!view || view.webContents.isDestroyed()) return
    try {
      this.window.contentView.removeChildView(view)
    } catch {
      // Not attached yet
    }
    this.window.contentView.addChildView(view)
    const wasStudio = this.overlayMode === 'studio'
    this.overlayMode = mode
    if (wasStudio !== (mode === 'studio')) this.broadcastState(true, false)
  }

  private destroyPageView(managed: ManagedTab): void {
    clearTimeout(managed.agentSurfaceTimer)
    managed.agentSurfaceTimer = undefined
    this.cdp.unregisterTab(managed.info.id)
    managed.info.xRayEnabled = false
    managed.info.xRayCount = 0
    const view = managed.view
    if (!view) return
    managed.view = null
    for (const reject of managed.loadFailures ?? []) reject('TAB_DESTROYED')
    delete managed.navigation
    clearTimeout(this.semanticTimers.get(managed.info.id))
    this.semanticTimers.delete(managed.info.id)
    const wc = view.webContents
    if (!wc.isDestroyed()) this.wcIdToTabId.delete(wc.id)
    try {
      if (!this.window.isDestroyed()) this.window.contentView.removeChildView(view)
    } finally {
      if (!wc.isDestroyed()) wc.close()
    }
  }

  private pagePartition(managed: ManagedTab): string {
    const space = this.spaces.get(managed.info.spaceId)
    return this.isIncognito
      ? this.incognitoPartition!
      : managed.info.containerId
        ? getContainerPartition(managed.info.containerId)
        : space?.proxyConfig && space.proxyConfig.mode !== 'inherit'
          ? `persist:lucent-space-proxy-${space.id.replace(/[^a-zA-Z0-9_-]/g, '')}`
          : getSpacePartition(managed.info.spaceId, Boolean(space?.isolated))
  }

  private createPageView(partition: string): WebContentsView {
    return new WebContentsView({
      webPreferences: {
        partition,
        preload: join(__dirname, '../preload/page-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
        backgroundThrottling: true
      }
    })
  }

  handleNavigationHint(sender: WebContents, kind: 'tab' | 'url', value: string): void {
    if (sender !== this.chromeView.webContents && sender !== this._overlayView?.webContents) return
    if (kind === 'url') this.warmNavigation(value)
    else this.warmNavigation('', value)
  }

  private warmNavigation(url: string, sleepingId?: string): void {
    if (this.disposed || this.isIncognito || this.isAutomatedTestMode() || !this.window.isFocused()) return
    const tab = this.tabs.get(sleepingId ?? this.activeTabId ?? '')
    if (!tab || tab.info.spaceId !== this.activeSpaceId || this.isAiTaskSpace(tab.info.spaceId)) return
    if (sleepingId && (!tab.info.isHibernated || tab.view || tab.info.isInternal)) return
    const origin = warmOrigin(sleepingId ? tab.info.url : url)
    if (!origin) return
    const partition = this.pagePartition(tab)
    const config = tab.info.containerId ? undefined : this.spaces.get(tab.info.spaceId)?.proxyConfig
    const session = readySession(partition, config)
    if (!session || (tab.view && tab.view.webContents.session !== session)) return
    try {
      this.warmup.connect(session, origin)
      if (sleepingId && freemem() >= 1.5 * 1024 ** 3) {
        this.warmup.prepare(sleepingId, partition, () => this.createPageView(partition))
      }
    } catch (error) {
      console.warn('[Lucent] Skipped navigation warmup', (error as Error).name)
    }
  }

  private attachPageViewForTab(managed: ManagedTab, url: string): void {
    const space = this.spaces.get(managed.info.spaceId)
    const partition = this.pagePartition(managed)
    this.ensurePartitionWired(partition)
    if (space?.proxyConfig && space.proxyConfig.mode !== 'inherit' && !managed.info.containerId) {
      void applySpaceProxyOverride(partition, space.proxyConfig).catch(error => {
        console.warn('[Lucent] Space proxy update failed', error.name)
      })
    }

    const view = this.warmup?.take(managed.info.id, partition) ?? this.createPageView(partition)
    const theme = this.settings.get().theme
    const dark = this.isIncognito || ['graphite', 'moonlight', 'aurora', 'neon'].includes(theme) ||
      animeScene(theme)?.mode === 'dark'
    view.setBackgroundColor(dark ? '#151820' : '#f7f9fc')
    managed.info.pageCover = managed.info.isHibernated ? 'restore' : 'initial'
    view.setBorderRadius(VIEWPORT_RADIUS)
    managed.view = view

    const wc = view.webContents
    const tabId = managed.info.id
    const wcId = wc.id
    this.wcIdToTabId.set(wcId, tabId)
    let hoverTimer: ReturnType<typeof setTimeout> | undefined
    wc.on('update-target-url', (_event, target) => {
      clearTimeout(hoverTimer)
      if (!target || this.isIncognito || tabId !== this.activeTabId) return
      hoverTimer = setTimeout(() => {
        if (tabId === this.activeTabId && managed.view === view && !wc.isDestroyed()) {
          this.warmNavigation(target)
        }
      }, 120)
    })
    wc.once('destroyed', () => {
      clearTimeout(hoverTimer)
      if (this.wcIdToTabId.get(wcId) === tabId) {
        this.wcIdToTabId.delete(wcId)
      }
    })
    this.cdp.registerTab(tabId, wc)

    wc.setWindowOpenHandler(({ url: targetUrl, disposition, features }) => {
      const feat = (features || '').toLowerCase()
      const wantsSizedPopup =
        disposition === 'new-window' &&
        (/\b(width|height)\s*=/.test(feat) || /\bpopup\b/.test(feat) || targetUrl === 'about:blank')

      if (wantsSizedPopup && (!targetUrl || targetUrl === 'about:blank' || /^https?:\/\//i.test(targetUrl))) {
        const wMatch = /\bwidth\s*=\s*(\d+)/.exec(feat)
        const hMatch = /\bheight\s*=\s*(\d+)/.exec(feat)
        const popupW = Math.max(420, Math.min(1100, wMatch ? Number(wMatch[1]) : 540))
        const popupH = Math.max(460, Math.min(860, hMatch ? Number(hMatch[1]) : 680))
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: popupW,
            height: popupH,
            autoHideMenuBar: true,
            icon: getLucentAppIcon(),
            webPreferences: {
              partition,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              spellcheck: true
            }
          }
        }
      }

      if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
        this.openLinkFromTab(tabId, targetUrl, disposition !== 'background-tab')
      }
      return { action: 'deny' }
    })

    wc.on('did-create-window', (childWin) => {
      if (this.getAgentControlState(managed.info.spaceId)?.mode === 'agent-controlling') {
        this.agentDownloads.inherit(wc, childWin.webContents)
      }
      childWin.setMenuBarVisibility(false)
      childWin.setMenu(null)
    })

    wc.on('context-menu', (_e, params) => {
      if (this.getAgentControlState(managed.info.spaceId)?.mode === 'agent-controlling') {
        return
      }
      this.showPageContextMenu(tabId, wc, params)
    })

    wc.on('dom-ready', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (managed.info.loadStage === 'committed') {
        view.setBackgroundColor('#ffffff')
        setLoadStage(managed, 'interactive')
        if (managed.info.spaceId === this.activeSpaceId) this.broadcastState(false, false)
      }
      if (this.agentControlSessions.has(managed.info.spaceId)) {
        this.pushAgentControlToTab(tabId)
      }
      const curUrl = wc.getURL()
      const host = normalizeOriginAndHost(curUrl)?.host
      if (host && this.readingEnabled(host)) wc.send('page:reading-enabled', true, tabId === this.collapsedTab)
      this.pushPrivacyShieldConfig(wc)
      void this.pageMods.applyMatchingModsToTab(wc, curUrl)
      void this.mediaController.applySavedSpeedToWebContents(wc, curUrl)
      void this.focusGuard.enforceOnWebContents(wc, curUrl)
      void this.devPowerLab.syncMocksToWebContents(wc)
      if (this.workflows.isRecordingTab(tabId)) {
        this.workflows.syncRecordingToWebContents(tabId, wc)
      }
    })

    wc.on('found-in-page', (_e, result) => {
      if (tabId !== this.activeTabId) return
      this.findState = {
        query: this.findState.query,
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches
      }
      this.pushFindState()
    })

    wc.on('media-started-playing', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      managed.info.isAudible = true
      this.broadcastState()
    })
    wc.on('media-paused', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      managed.info.isAudible = false
      this.broadcastState()
    })

    const syncNavState = (recordHistory = false): void => {
      if (managed.view !== view || wc.isDestroyed()) return
      const current = wc.getURL()
      if (managed.info.pageCover !== 'network' && managed.info.pageCover !== 'stopped' && current && current !== managed.info.url) {
        this.tabThumbnails.delete(tabId)
        managed.info.url = current
      }
      managed.info.title = wc.getTitle() || managed.info.url
      managed.info.canGoBack = wc.navigationHistory.canGoBack()
      managed.info.canGoForward = wc.navigationHistory.canGoForward()
      managed.info.zoomFactor = wc.getZoomFactor()
      if (recordHistory && managed.info.loadStage !== 'failed' && managed.info.loadStage !== 'stopped' &&
          !this.isIncognito && this.settings.get().browser.recordHistory) {
        this.data.recordVisit(managed.info.url, managed.info.title, managed.info.favicon)
      }
      this.broadcastState()
    }

    wc.on('did-start-loading', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      clearTimeout(hoverTimer)
      clearTimeout(this.semanticTimers.get(tabId))
      this.semanticTimers.delete(tabId)
      managed.lastLoadError = undefined
      if (tabId === this.collapsedTab) this.collapseHeader(false)
      setLoadStage(managed, 'request')
      managed.info.readerActive = false
      managed.info.translateActive = false
      managed.info.blockedCount = 0
      this.adblock.resetForWebContents(wc.id)
      if (this.overlayMode === 'selection') this.hideOverlay()
      this.broadcastState()
    })
    wc.on('did-stop-loading', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (managed.info.isLoading) setLoadStage(managed, 'complete')
      const defaultZoom = this.settings.get().browser.defaultZoom || 1
      if (Math.abs(wc.getZoomFactor() - 1) < 0.001 && Math.abs(defaultZoom - 1) > 0.001) {
        wc.setZoomFactor(defaultZoom)
      }
      syncNavState(true)
      if (this.agentControlSessions.has(managed.info.spaceId)) {
        this.pushAgentControlToTab(tabId)
      }
      // Page mods and recording are initialized on dom-ready, once per document.
      if (this.spaces.get(managed.info.spaceId)?.activeTabId === tabId) {
        this.scheduleSpaceThumbnailCapture(managed.info.spaceId, 650)
      }

      // Low-priority local semantic memory indexing + proactive memory recall (never in Incognito)
      if (
        !this.isIncognito &&
        this.settings.get().browser.semanticMemoryEnabled !== false &&
        !this.isAutomatedTestMode()
      ) {
        const prevT = this.semanticTimers.get(tabId)
        if (prevT) clearTimeout(prevT)
        const timer = setTimeout(() => {
          this.semanticTimers.delete(tabId)
          if (wc.isDestroyed() || wc.isLoadingMainFrame() || managed.view !== view) return
          const currentUrl = wc.getURL()
          const currentTitle = wc.getTitle()
          if (!/^https?:\/\//i.test(currentUrl)) return
          void wc
            .executeJavaScript(`(document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1800)`)
            .then((text) => {
              if (managed.view !== view || wc.isDestroyed() || wc.isLoadingMainFrame() || wc.getURL() !== currentUrl) return
              if (typeof text === 'string') {
                const curSettings = this.settings.get()
                if (curSettings.browser.semanticMemoryEnabled === false) return
                // Run proactive related-page discovery BEFORE indexing current page
                const related = this.semanticMemory.findRelatedPages(
                  currentUrl,
                  currentTitle,
                  text,
                  curSettings,
                  3
                )
                this.memoryRecallByTab.set(tabId, related)
                if (!this.chromeView.webContents.isDestroyed()) {
                  this.chromeView.webContents.send(IPC.MEMORY_RECALL_UPDATED, {
                    tabId,
                    items: related
                  })
                }
                void this.semanticMemory.indexPage(currentUrl, currentTitle, text, curSettings)
              }
            })
            .catch(() => {})
        }, 2000)
        this.semanticTimers.set(tabId, timer)
      }
    })
    wc.on('ipc-message', (event, channel, hide) => {
      if (channel !== 'page:reading-scroll' || typeof hide !== 'boolean' || event.senderFrame !== wc.mainFrame) return
      if (managed.view === view && tabId === this.activeTabId && !managed.info.pageCover) this.collapseHeader(hide)
    })
    wc.on('did-change-theme-color', (_event, color) => {
      if (managed.view !== view || wc.isDestroyed()) return
      const next = color && /^#[a-f0-9]{6}$/i.test(color) ? color : undefined
      if (next === managed.info.siteColor) return
      managed.info.siteColor = next
      if (tabId === this.activeTabId) this.broadcastState(false, false)
    })
    wc.on('did-navigate', () => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (managed.info.isLoading) setLoadStage(managed, 'committed')
      delete managed.info.siteColor
      if (wc.getURL() !== managed.info.url) this.tabThumbnails.delete(tabId)
      syncNavState(true)
      this.workflows.recordNavigation(tabId, managed.info.url)
      const pending = this.pendingPasswordSaves.get(tabId)
      if (pending) {
        const curParsed = normalizeOriginAndHost(managed.info.url)
        if (
          !curParsed ||
          getRegistrableBase(curParsed.host) !== getRegistrableBase(pending.prompt.host)
        ) {
          this.pendingPasswordSaves.delete(tabId)
          if (this.overlayMode === 'password-save-banner' && tabId === this.activeTabId) {
            this.hideOverlay()
          }
          this.broadcastState()
        }
      }
    })
    wc.on('did-navigate-in-page', () => syncNavState(false))
    wc.on('page-title-updated', (_e, title) => {
      if (managed.view !== view || wc.isDestroyed()) return
      managed.info.title = title || managed.info.url
      if (!this.isIncognito && this.settings.get().browser.recordHistory && !managed.info.isLoading) {
        this.data.recordVisit(managed.info.url, managed.info.title, managed.info.favicon)
      }
      this.broadcastState()
    })
    wc.on('page-favicon-updated', (_e, favicons) => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (favicons.length > 0) {
        managed.info.favicon = favicons[0]
        this.broadcastState()
      }
    })
    wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (!isMainFrame || errorCode === -3) return
      if (managed.info.loadStage === 'stopped') return
      recordNetworkFailure(managed, errorDescription)
      managed.info.title = `加载失败 (${errorDescription})`
      if (validatedURL) managed.info.url = validatedURL
      this.broadcastState()
    })

    // Per-tab renderer crash isolation & safe auto-standby recovery
    wc.on('render-process-gone', (_e, details) => {
      if (managed.view !== view || wc.isDestroyed()) return
      if (this.disposed || details.reason === 'clean-exit') return
      if (!this.tabs.has(tabId)) return
      console.warn(`[LUCENT] Tab ${tabId} render-process-gone: ${details.reason}`)
      sleepPage(managed, tab => this.destroyPageView(tab))
      if (tabId === this.activeTabId) {
        this.sendToast('当前网页进程意外崩溃，已安全隔离；点击刷新或重新切换即可恢复', 'warn')
      }
      this.syncAttachedPageView()
      this.layoutViews()
      this.broadcastState(true)
    })

    wc.on('unresponsive', () => {
      if (this.disposed || tabId !== this.activeTabId) return
      this.sendToast('当前网页暂时无响应，正在等待恢复（可点击刷新重置）', 'warn')
    })

    // Sync TopBar highlight & F12/Ctrl+Shift+I toggle when user opens/closes Chrome native DevTools
    wc.on('devtools-opened', () => {
      this.wireNativeDevToolsShortcuts(wc)
      if (tabId === this.activeTabId) this.broadcastState(true)
    })
    wc.on('devtools-closed', () => {
      if (tabId === this.activeTabId) this.broadcastState(true)
    })

    wc.on('before-mouse-event', (_event, input) => {
      if (input.type === 'mouseDown') this.agentDownloads.humanInput(wc)
    })
    wc.on('before-input-event', (event, input) => {
      if (input.isComposing || input.type !== 'keyDown') return
      this.agentDownloads.humanInput(wc)
      if (tabId === this.collapsedTab && (input.key === 'Escape' || input.control || input.meta)) {
        this.collapseHeader(false)
      }
      const mod = input.control || input.meta
      const key = input.key.toLowerCase()

      if (input.alt && !mod && key === 's') {
        event.preventDefault()
        this.handleAltSpaceCycle()
        return
      }
      if ((input.alt && !mod && key === 'arrowleft') || (process.platform === 'darwin' && input.meta && !input.shift && key === '[')) {
        event.preventDefault()
        this.goBack(tabId)
        return
      }
      if ((input.alt && !mod && key === 'arrowright') || (process.platform === 'darwin' && input.meta && !input.shift && key === ']')) {
        event.preventDefault()
        this.goForward(tabId)
        return
      }
      if (process.platform === 'darwin' && input.meta && input.alt && key === 'i') {
        event.preventDefault()
        this.openDevTools()
        return
      }

      if (key === 'f12') {
        event.preventDefault()
        this.openDevTools(tabId)
        return
      }
      if (key === 'f11') {
        event.preventDefault()
        this.toggleFullScreen()
        return
      }
      if (!mod) return

      if (key === 'tab') {
        event.preventDefault()
        this.cycleTab(input.shift ? -1 : 1)
      } else if (/^[1-9]$/.test(key)) {
        event.preventDefault()
        this.switchTabByIndex(Number(key))
      } else if (key === 'n' && input.shift) {
        event.preventDefault()
        void this.openNewWindow(true)
      } else if (key === 'n') {
        event.preventDefault()
        void this.openNewWindow(false)
      } else if (key === 'b' && input.shift) {
        event.preventDefault()
        this.toggleBookmarksBar()
      } else if (key === 's') {
        event.preventDefault()
        void this.savePageAs(tabId)
      } else if (key === 'u' && !input.shift) {
        event.preventDefault()
        this.viewPageSource(tabId)
      } else if (key === 'k') {
        event.preventDefault()
        this.showCommandPalette()
      } else if (key === 'a' && input.shift) {
        event.preventDefault()
        void this.setOverviewMode('tabs')
      } else if (key === 'i' && input.shift) {
        event.preventDefault()
        this.openDevTools(tabId)
      } else if (key === 't' && input.shift) {
        event.preventDefault()
        this.reopenClosedTab()
      } else if (key === 't') {
        event.preventDefault()
        this.createTab('lucent://newtab', true)
      } else if (key === 'w') {
        event.preventDefault()
        this.closeTab(tabId)
      } else if (key === 'l') {
        event.preventDefault()
        this.chromeView.webContents.focus()
        this.chromeView.webContents.send(IPC.CHROME_FOCUS_OMNIBOX)
      } else if (key === 'r') {
        event.preventDefault()
        this.reload(tabId)
      } else if (key === 'f') {
        event.preventDefault()
        this.showFindBar()
      } else if (key === 'h') {
        event.preventDefault()
        this.showHistoryPopover()
      } else if (key === 'j') {
        event.preventDefault()
        this.showDownloadsPopover()
      } else if (key === 'o' && input.shift) {
        event.preventDefault()
        this.showBookmarksPopover()
      } else if (key === 'd') {
        event.preventDefault()
        this.toggleBookmarkForActiveTab()
      } else if (key === 'p') {
        event.preventDefault()
        this.printPage(tabId)
      } else if (key === ',') {
        event.preventDefault()
        this.openOrFocusInternal('lucent://settings')
      } else if (key === '=' || key === '+') {
        event.preventDefault()
        this.zoomTab('in', tabId)
      } else if (key === '-') {
        event.preventDefault()
        this.zoomTab('out', tabId)
      } else if (key === '0') {
        event.preventDefault()
        this.zoomTab('reset', tabId)
      } else if (key === 'b') {
        event.preventDefault()
        this.setSidebar(!this.sidebarOpen)
      } else if (input.shift && key === 'u') {
        event.preventDefault()
        this.showStudioPopover()
      } else if (key === '\\') {
        event.preventDefault()
        if (this.layoutMode === 'top') {
          this.setLayoutMode('vertical')
        } else {
          this.setLeftRailCollapsed(!this.leftRailCollapsed)
        }
      }
    })

    beginLoad(managed, url, () => this.broadcastState(), true)
  }

  private setViewBoundsIfChanged(
    view: WebContentsView,
    rect: { x: number; y: number; width: number; height: number }
  ): void {
    const prev = this.lastViewBounds.get(view)
    if (
      prev &&
      prev.x === rect.x &&
      prev.y === rect.y &&
      prev.width === rect.width &&
      prev.height === rect.height
    ) {
      return
    }
    this.lastViewBounds.set(view, rect)
    view.setBounds(rect)
  }

  private syncAttachedPageView(): void {
    for (const tab of this.tabs.values()) {
      if (tab.view) {
        this.lastViewBounds.delete(tab.view)
        try {
          this.window.contentView.removeChildView(tab.view)
        } catch {
          // Not attached
        }
      }
    }
    if (this.peekView) {
      this.lastViewBounds.delete(this.peekView)
      try {
        this.window.contentView.removeChildView(this.peekView)
      } catch {
        // Not attached
      }
    }

    // Only active operations need an off-screen compositor surface during layout changes.
    for (const tab of this.tabs.values()) {
      if (tab.view && tab.agentSurfaceTimer && !this.isPresented(tab.info.id)) {
        try {
          this.window.contentView.addChildView(tab.view, 0)
          const b = tab.view.getBounds()
          if (b.width < 320 || b.height < 240) {
            tab.view.setBounds({ x: 0, y: 0, width: 1280, height: 860 })
          }
        } catch {
          // Ignore
        }
      }
    }

    if (!this.activeTabId || this.spacesOverviewOpen || this.chromeModalOpen) return
    const space = this.spaces.get(this.activeSpaceId)
    const tile = space?.tileLayout
    if (tile && tile.mode !== 'single' && tile.tabIds.length >= 2) {
      for (const tid of tile.tabIds) {
        const m = this.tabs.get(tid)
        if (m && !m.info.isInternal && m.view) {
          this.cdp.clearAgentEmulation(m.info.id)
          this.window.contentView.addChildView(m.view)
        }
      }
    } else {
      const active = this.tabs.get(this.activeTabId)
      if (active && !active.info.isInternal && active.view) {
        this.cdp.clearAgentEmulation(active.info.id)
        this.window.contentView.addChildView(active.view)
      }

      if (space?.splitTabId && space.splitTabId !== this.activeTabId) {
        const splitTab = this.tabs.get(space.splitTabId)
        if (splitTab && !splitTab.info.isInternal && splitTab.view) {
          this.window.contentView.addChildView(splitTab.view)
        }
      }
    }

    if (this.peekView && !this.peekView.webContents.isDestroyed()) {
      this.window.contentView.addChildView(this.peekView)
    }

    // Reattaching a native page changes the stacking order even when bounds and text stay identical.
    this.utility.restoreStack?.()
    if (this.overlayMode !== 'hidden') {
      this.mountOverlayTop(this.overlayMode)
    }
  }

  layoutViews(skipChromeBounds = false): void {
    if (this.utility?.render) this.utility.render()
    // Navigation can request layout while minimized. Keep the last usable bounds.
    if (this.window.isMinimized()) return
    const [width, height] = this.window.getContentSize()
    if (width <= 0 || height <= 0) return
    if (!skipChromeBounds) {
      this.setViewBoundsIfChanged(this.chromeView, { x: 0, y: 0, width, height })
    }

    const topOffset = this.getHeaderHeight()
    const leftOffset =
      this.layoutMode === 'top'
        ? FRAME_GAP
        : this.leftRailCollapsed
          ? LEFT_RAIL_COLLAPSED
          : LEFT_RAIL_EXPANDED
    const rightSidebarReserve = this.sidebarOpen ? this.sidebarWidth + FRAME_GAP : 0
    const rightShelfReserve = this.dropShelfOpen ? 292 : 0

    const pageX = leftOffset + 1
    const pageY = topOffset + 1
    const pageWidth = Math.max(
      260,
      width - leftOffset - FRAME_GAP - rightSidebarReserve - rightShelfReserve - 2
    )
    const pageHeight = Math.max(180, height - topOffset - FRAME_GAP - 2)

    if (this.activeTabId && !this.chromeModalOpen) {
      const active = this.tabs.get(this.activeTabId)
      const space = this.spaces.get(this.activeSpaceId)
      const tile = space?.tileLayout
      const tiledViews =
        tile && tile.mode !== 'single'
          ? tile.tabIds
              .map((tid) => this.tabs.get(tid))
              .filter((m): m is ManagedTab => Boolean(m && !m.info.isInternal && m.view))
          : []

      if (tile && tile.mode !== 'single' && tiledViews.length >= 2) {
        const rx = tile.ratioX || 0.5
        const ry = tile.ratioY || 0.5
        const gap = SPLIT_DIVIDER_GAP
        const leftW = Math.max(200, Math.round((pageWidth - gap) * rx))
        const rightW = Math.max(200, pageWidth - gap - leftW)
        const topH = Math.max(140, Math.round((pageHeight - gap) * ry))
        const botH = Math.max(140, pageHeight - gap - topH)

        if (tile.mode === '2-row') {
          this.setViewBoundsIfChanged(tiledViews[0].view!, { x: pageX, y: pageY, width: pageWidth, height: topH })
          this.setViewBoundsIfChanged(tiledViews[1].view!, { x: pageX, y: pageY + topH + gap, width: pageWidth, height: botH })
        } else if (tile.mode === '3-left' && tiledViews.length >= 3) {
          this.setViewBoundsIfChanged(tiledViews[0].view!, { x: pageX, y: pageY, width: leftW, height: pageHeight })
          this.setViewBoundsIfChanged(tiledViews[1].view!, { x: pageX + leftW + gap, y: pageY, width: rightW, height: topH })
          this.setViewBoundsIfChanged(tiledViews[2].view!, { x: pageX + leftW + gap, y: pageY + topH + gap, width: rightW, height: botH })
        } else if (tile.mode === '4-grid' && tiledViews.length >= 4) {
          this.setViewBoundsIfChanged(tiledViews[0].view!, { x: pageX, y: pageY, width: leftW, height: topH })
          this.setViewBoundsIfChanged(tiledViews[1].view!, { x: pageX + leftW + gap, y: pageY, width: rightW, height: topH })
          this.setViewBoundsIfChanged(tiledViews[2].view!, { x: pageX, y: pageY + topH + gap, width: leftW, height: botH })
          this.setViewBoundsIfChanged(tiledViews[3].view!, { x: pageX + leftW + gap, y: pageY + topH + gap, width: rightW, height: botH })
        } else {
          this.setViewBoundsIfChanged(tiledViews[0].view!, { x: pageX, y: pageY, width: leftW, height: pageHeight })
          this.setViewBoundsIfChanged(tiledViews[1].view!, { x: pageX + leftW + gap, y: pageY, width: rightW, height: pageHeight })
        }
      } else {
        const splitTab =
          space?.splitTabId && space.splitTabId !== this.activeTabId
            ? this.tabs.get(space.splitTabId)
            : null
        const hasSplitWeb = Boolean(
          active &&
            !active.info.isInternal &&
            active.view &&
            splitTab &&
            !splitTab.info.isInternal &&
            splitTab.view
        )

        if (hasSplitWeb && active?.view && splitTab?.view) {
          const ratio = space?.splitRatio ?? 0.5
          const leftW = Math.max(220, Math.round((pageWidth - SPLIT_DIVIDER_GAP) * ratio))
          const rightW = Math.max(220, pageWidth - SPLIT_DIVIDER_GAP - leftW)
          this.setViewBoundsIfChanged(active.view, {
            x: pageX,
            y: pageY,
            width: leftW,
            height: pageHeight
          })
          this.setViewBoundsIfChanged(splitTab.view, {
            x: pageX + leftW + SPLIT_DIVIDER_GAP,
            y: pageY,
            width: rightW,
            height: pageHeight
          })
        } else if (active && !active.info.isInternal && active.view) {
          this.setViewBoundsIfChanged(active.view, {
            x: pageX,
            y: pageY,
            width: pageWidth,
            height: pageHeight
          })
        }
      }
    }

    // Centered Shift-Click Peek Floating Preview Window
    if (this.peekView && !this.peekView.webContents.isDestroyed()) {
      const peekW = Math.max(540, Math.min(1140, Math.round(width * 0.78)))
      const peekH = Math.max(400, Math.round((height - 92) * 0.84))
      const peekX = Math.round((width - peekW) / 2)
      const peekY = Math.max(66, Math.round((height - peekH) / 2) + 12)
      this.setViewBoundsIfChanged(this.peekView, {
        x: peekX,
        y: peekY + PEEK_HEADER_HEIGHT,
        width: peekW,
        height: Math.max(260, peekH - PEEK_HEADER_HEIGHT)
      })
    }
  }
}
