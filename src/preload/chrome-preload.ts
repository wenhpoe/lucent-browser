import { contextBridge, ipcRenderer } from 'electron'
import type { Appearance } from '@shared/glass'
import type { NewTabMatch, SearchPhase } from '@shared/new-tab-search'
import { IPC } from '@shared/ipc-channels'
window.addEventListener('online', () => ipcRenderer.send('chrome:online'))
import type {
  AccountContainer,
  AiWatchRule,
  ApiLabReplayRequest,
  ApiLabReplayResponse,
  ApiMockRule,
  AppUpdateState,
  AutofillProfileItem,
  AutopilotStepEvent,
  BookmarkItem,
  AiTask,
  BrowserStateSnapshot,
  ChatRequestPayload,
  ChatStreamEvent,
  ChromeExtensionInfo,
  ClipNoteItem,
  CloudSyncConfig,
  CloudSyncResult,
  CustomShortcutsConfig,
  DeepResearchEvent,
  DeepResearchSource,
  DefaultBrowserStatus,
  DeviceEmulationConfig,
  DevToolsConsoleEntry,
  DevToolsDockMode,
  DevToolsDomNode,
  DevToolsEventPayload,
  DevToolsNetworkEntry,
  DevToolsNodeDetails,
  DevToolsPanelTab,
  DevToolsStorageSnapshot,
  DownloadItemInfo,
  DropShelfItem,
  ExtractedPageContent,
  ExtractedTableResult,
  FocusGuardState,
  GithubAccountProfile,
  GithubAuthMode,
  GithubDeviceAuthSession,
  HistoryItem,
  InlineWriterRequest,
  LayoutMode,
  LucentSettings,
  McpServerStatus,
  MediaTabPrefs,
  MemoryMetricsSnapshot,
  MemoryRecallMatch,
  PullDeviceTabsRequest,
  SendTabsToDeviceRequest,
  SyncedDeviceSnapshot,
  SyncStatusEvent,
  OfflineArchiveItem,
  OmniboxCommandResult,
  OmniboxSuggestion,
  OverviewMode,
  PageVibeMod,
  PasswordEntrySummary,
  PasswordGenerateOptions,
  PasswordImportResult,
  PasswordTotpCode,
  PasswordUpsertInput,
  PasswordVaultStatus,
  PowerHubSection,
  PrivacyShieldSettings,
  RssSnapshot,
  SelectionActionEvent,
  SemanticMemoryItem,
  SessionTemplateSummary,
  SmartFormFillResult,
  SpaceProxyConfig,
  TabGroupColorId,
  TileLayoutMode,
  TileLayoutPreset,
  VideoDigestResult,
  WorkflowRecordStatus,
  WorkflowRunEvent,
  WorkflowSkill,
  WorkflowStep,
  XRayCaptureItem
} from '@shared/types'

export interface LucentChromeAPI {
  onAppearance: (cb: (next: Appearance) => void) => () => void
  platform: NodeJS.Platform
  // Window & layout
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  closeWindow: () => Promise<void>
  toggleFullScreen: () => Promise<void>
  newWindow: (initialUrl?: string) => Promise<void>
  newIncognitoWindow: (initialUrl?: string) => Promise<void>
  setSidebar: (open: boolean, width?: number) => Promise<void>
  setLeftRailCollapsed: (collapsed: boolean) => Promise<void>
  setLayoutMode: (mode: LayoutMode) => Promise<void>
  setDevTools: (opts: {
    open?: boolean
    dock?: DevToolsDockMode
    width?: number
    height?: number
    tab?: DevToolsPanelTab
  }) => Promise<void>
  resizeLayoutLive: (payload: {
    target: 'devtools' | 'sidebar' | 'split'
    width?: number
    height?: number
    ratio?: number
  }) => void
  openCommandPalette: () => Promise<void>
  openStudioPopover: (anchorX?: number) => Promise<void>
  setSceneMotion: (value: 'on' | 'off') => Promise<void>
  openBookmarksPopover: (anchorX?: number, anchorY?: number, editing?: boolean) => Promise<void>
  openDownloadsPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openHistoryPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openMemoryPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openPasswordsPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openSiteInfoPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openMediaPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openTabsPopover: (anchorX?: number, anchorY?: number) => Promise<void>
  openGroupEditor: (groupId: string, anchorX?: number, anchorY?: number) => Promise<void>
  createTabGroup: (
    tabId?: string,
    name?: string,
    color?: TabGroupColorId,
    openEditor?: { x?: number; y?: number }
  ) => Promise<string>
  updateTabGroup: (
    groupId: string,
    patch: { name?: string; color?: TabGroupColorId; collapsed?: boolean }
  ) => Promise<void>
  toggleTabGroupCollapsed: (groupId: string) => Promise<void>
  assignTabToGroup: (tabId: string, groupId: string | null) => Promise<void>
  createTabInGroup: (groupId: string, url?: string) => Promise<string | null>
  ungroupTabs: (groupId: string) => Promise<void>
  closeTabGroup: (groupId: string) => Promise<void>
  hibernateTabGroup: (groupId: string) => Promise<number>
  autoGroupTabsByDomain: () => Promise<{ groupsCreated: number; tabsGrouped: number }>
  deduplicateTabs: () => Promise<number>
  setSpacesOverview: (open: boolean) => Promise<void>
  setOverviewMode: (mode: OverviewMode) => Promise<void>
  createSpace: (opts?: {
    name?: string
    url?: string
    activate?: boolean
    keepOverviewOpen?: boolean
    isolated?: boolean
  }) => Promise<string>
  switchSpace: (spaceId: string, closeOverview?: boolean) => Promise<void>
  renameSpace: (spaceId: string, name: string) => Promise<void>
  closeSpace: (spaceId: string) => Promise<void>
  hibernateSpace: (spaceId: string) => Promise<number>
  setSpaceAttention: (spaceId: string, needsAttention: boolean, label?: string) => Promise<void>
  getSpaceThumbnails: () => Promise<Record<string, string>>
  onSpaceThumbnailUpdated: (
    cb: (ev: { spaceId: string; dataUrl: string }) => void
  ) => () => void
  onSpacesAltCycle: (cb: () => void) => () => void
  onSpacesAltRelease: (cb: () => void) => () => void
  revealHeader: () => void
  previewTab: (anchor?: import('@shared/types').TabPreviewAnchor) => void
  cityWeather: (city: string) => Promise<string>
  getTabThumbnail: (id: string) => Promise<string | undefined>
  getTabThumbnails: () => Promise<Record<string, string>>
  onTabThumbnailUpdated: (cb: (ev: { tabId: string; dataUrl: string }) => void) => () => void
  batchCloseTabs: (tabIds: string[]) => Promise<number>
  batchHibernateTabs: (tabIds: string[]) => Promise<number>
  batchGroupTabs: (
    tabIds: string[],
    opts?: { groupId?: string; newGroupName?: string; color?: TabGroupColorId }
  ) => Promise<string | null>
  batchMoveTabsToSpace: (tabIds: string[], targetSpaceId: string) => Promise<number>

  // Split View & Peek Preview
  setSplitView: (opts: { tabId?: string | null; url?: string; ratio?: number }) => Promise<void>
  swapSplitView: () => Promise<void>
  closeSplitView: () => Promise<void>
  openPeek: (url: string) => Promise<void>
  closePeek: () => Promise<void>
  promotePeekToTab: () => Promise<void>
  reloadPeek: () => Promise<void>

  // Session Templates & AdBlock Shield
  listSessionTemplates: () => Promise<SessionTemplateSummary[]>
  saveSessionTemplate: (name: string) => Promise<SessionTemplateSummary>
  applySessionTemplate: (id: string) => Promise<boolean>
  deleteSessionTemplate: (id: string) => Promise<SessionTemplateSummary[]>
  toggleAdBlockForSite: (host: string) => Promise<{ enabled: boolean; allowlisted: boolean }>

  // Reader Mode & Bilingual Translate
  toggleReaderMode: (tabId?: string) => Promise<boolean>
  toggleBilingualTranslate: (
    tabId?: string,
    opts?: { forceRefresh?: boolean }
  ) => Promise<{ active: boolean; translatedCount?: number; cachedCount?: number; message?: string }>
  getTranslationCacheStats: () => Promise<{ entries: number; bytes: number }>
  clearTranslationCache: () => Promise<{ cleared: number }>

  // Local Semantic History Memory
  searchSemanticMemory: (query: string, limit?: number) => Promise<SemanticMemoryItem[]>
  getSemanticMemoryStats: () => Promise<{ count: number; provider: string }>
  clearSemanticMemory: () => Promise<void>

  // AI Webpage Autopilot
  startAutopilot: (goal: string, tabId?: string) => Promise<{ runId: string }>
  stopAutopilot: (runId?: string) => Promise<boolean>
  onAutopilotEvent: (cb: (ev: AutopilotStepEvent) => void) => () => void

  // Clip Notes & Scratchpad
  listNotes: () => Promise<ClipNoteItem[]>
  createNote: (input: {
    title: string
    content: string
    sourceUrl?: string
    sourceTitle?: string
  }) => Promise<ClipNoteItem>
  updateNote: (
    id: string,
    patch: { title?: string; content?: string; pinned?: boolean }
  ) => Promise<ClipNoteItem | null>
  deleteNote: (id: string) => Promise<ClipNoteItem[]>
  onNotesUpdated: (cb: (items: ClipNoteItem[]) => void) => () => void
  getMemoryMetrics: () => Promise<MemoryMetricsSnapshot>
  boostMemory: () => Promise<{
    hibernatedCount: number
    freedMB: number
    metrics: MemoryMetricsSnapshot
  }>
  hibernateTab: (tabId: string) => Promise<boolean>
  hibernateBackgroundTabs: () => Promise<number>
  getState: () => Promise<BrowserStateSnapshot>
  onStateUpdated: (cb: (state: BrowserStateSnapshot) => void) => () => void
  onAiTasksUpdated: (cb: (tasks: AiTask[]) => void) => () => void

  // Tabs & navigation
  createTab: (url?: string, activate?: boolean) => Promise<string>
  switchTab: (tabId: string) => Promise<void>
  closeTab: (tabId: string) => Promise<void>
  closeOtherTabs: (tabId: string) => Promise<void>
  closeTabsToRight: (tabId: string) => Promise<void>
  duplicateTab: (tabId: string) => Promise<void>
  togglePinTab: (tabId: string) => Promise<void>
  toggleMuteTab: (tabId: string) => Promise<void>
  reopenClosedTab: () => Promise<void>
  reorderTab: (
    tabId: string,
    targetTabId: string,
    position?: 'before' | 'after',
    targetGroupId?: string | null
  ) => Promise<void>
  detachTabToNewWindow: (tabId: string) => Promise<void>
  cycleTab: (direction: 1 | -1) => Promise<void>
  switchTabByIndex: (oneBasedIndex: number) => Promise<void>
  savePageAs: (tabId?: string) => Promise<boolean>
  exportPageToPdf: (tabId?: string) => Promise<boolean>
  viewPageSource: (tabId?: string) => Promise<void>
  togglePictureInPicture: (tabId?: string) => Promise<boolean>
  navigationHint: (kind: 'tab' | 'url', value: string) => void
  newTabMatches: (tabId: string, query: string, phase: SearchPhase) => Promise<NewTabMatch[]>
  getOmniboxSuggestions: (query: string) => Promise<OmniboxSuggestion[]>
  showOmniboxSuggest: (payload: {
    query: string
    anchorRect: { x: number; y: number; width: number }
    items: OmniboxSuggestion[]
    selectedIndex: number
  }) => void
  hideOmniboxSuggest: () => void
  showTabContextMenu: (tabId: string, x?: number, y?: number) => Promise<void>
  showBrowserAppMenu: (anchorX?: number, anchorY?: number) => Promise<void>
  navigate: (tabId: string, url: string) => Promise<void>
  submitOmnibox: (input: string) => Promise<OmniboxCommandResult>
  goBack: (tabId?: string) => Promise<void>
  goForward: (tabId?: string) => Promise<void>
  reload: (tabId?: string) => Promise<void>
  stop: (tabId?: string) => Promise<void>
  openDevTools: (tabId?: string, panelTab?: DevToolsPanelTab) => Promise<void>
  openNativeDevTools: (tabId?: string) => Promise<void>
  printPage: (tabId?: string) => Promise<void>
  zoomTab: (action: 'in' | 'out' | 'reset', tabId?: string) => Promise<number>
  openFindBar: () => Promise<void>

  // Bookmarks, History, Downloads & Privacy
  listBookmarks: () => Promise<BookmarkItem[]>
  toggleBookmark: (
    url?: string,
    title?: string,
    favicon?: string,
    folder?: string
  ) => Promise<{ bookmarked: boolean; items: BookmarkItem[] }>
  removeBookmark: (id: string) => Promise<BookmarkItem[]>
  updateBookmark: (
    id: string,
    patch: { title?: string; url?: string; folder?: string }
  ) => Promise<BookmarkItem[]>
  importBookmarksHtml: (
    html: string
  ) => Promise<{ imported: number; skipped: number; items: BookmarkItem[] }>
  exportBookmarksHtml: () => Promise<string>
  toggleBookmarksBar: () => Promise<boolean>
  onBookmarksUpdated: (cb: (items: BookmarkItem[]) => void) => () => void

  listHistory: (query?: string) => Promise<HistoryItem[]>
  removeHistory: (id: string) => Promise<HistoryItem[]>
  clearHistory: () => Promise<HistoryItem[]>

  listDownloads: () => Promise<DownloadItemInfo[]>
  onDownloadsUpdated: (cb: (items: DownloadItemInfo[]) => void) => () => void
  togglePauseDownload: (id: string) => Promise<void>
  cancelDownload: (id: string) => Promise<void>
  openDownloadedFile: (savePath: string) => Promise<void>
  showDownloadInFolder: (savePath: string) => Promise<void>
  clearFinishedDownloads: () => Promise<DownloadItemInfo[]>
  openDownloadsDir: () => Promise<void>

  clearBrowsingData: (opts: {
    history?: boolean
    cache?: boolean
    cookies?: boolean
  }) => Promise<{ ok: boolean }>

  // Local Encrypted Password Vault & 2FA TOTP
  vaultGetStatus: () => Promise<PasswordVaultStatus>
  vaultList: (query?: string, spaceId?: string) => Promise<PasswordEntrySummary[]>
  vaultUpsert: (input: PasswordUpsertInput) => Promise<PasswordEntrySummary | null>
  vaultDelete: (id: string) => Promise<boolean>
  vaultReveal: (id: string) => Promise<{ password: string; totpSecret?: string } | null>
  vaultGetTotpCode: (id: string) => Promise<PasswordTotpCode | null>
  vaultPreviewTotp: (rawSecret: string) => Promise<PasswordTotpCode | null>
  vaultGeneratePassword: (opts?: PasswordGenerateOptions) => Promise<string>
  vaultSetMasterPassword: (
    newPassword: string,
    currentPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>
  vaultUnlock: (masterPassword: string) => Promise<{ ok: boolean; error?: string }>
  vaultLock: () => Promise<void>
  vaultSetAutoLock: (minutes: number) => Promise<void>
  vaultRemoveNeverSave: (host: string) => Promise<PasswordVaultStatus>
  vaultImportCsv: (csvText: string) => Promise<PasswordImportResult>
  vaultExportCsv: () => Promise<string | null>
  vaultFillActive: (id: string, includeTotp?: boolean) => Promise<boolean>
  onVaultUpdated: (cb: () => void) => () => void

  // General Form Autofill Profiles
  onAutofillUpdated: (cb: (value: AutofillProfileItem[]) => void) => () => void
  autofillList: () => Promise<AutofillProfileItem[]>
  autofillUpsert: (
    input: Omit<AutofillProfileItem, 'id' | 'updatedAt'> & { id?: string }
  ) => Promise<AutofillProfileItem>
  autofillDelete: (id: string) => Promise<AutofillProfileItem[]>
  autofillFillActive: (id: string) => Promise<boolean>

  // Chrome Extensions
  extensionsList: () => Promise<ChromeExtensionInfo[]>
  extensionsInstallDialog: () => Promise<{ ok: boolean; error?: string }>
  extensionsInstallPath: (
    dirPath: string
  ) => Promise<{ ok: boolean; extension?: ChromeExtensionInfo; error?: string }>
  extensionsToggle: (idOrPath: string, enabled: boolean) => Promise<ChromeExtensionInfo[]>
  extensionsRemove: (idOrPath: string) => Promise<ChromeExtensionInfo[]>
  extensionsOpenPopup: (extensionId: string) => Promise<void>
  onExtensionsUpdated: (cb: (items: ChromeExtensionInfo[]) => void) => () => void

  // Default Browser Registration
  getDefaultBrowserStatus: () => Promise<DefaultBrowserStatus>
  setAsDefaultBrowser: () => Promise<{
    ok: boolean
    isDefaultHttp: boolean
    isDefaultHttps: boolean
  }>

  // CDP Network X-Ray
  toggleXRay: (tabId: string, enabled?: boolean) => Promise<boolean>
  getXRayItems: (tabId: string) => Promise<XRayCaptureItem[]>
  clearXRay: (tabId: string) => Promise<void>

  // Built-in Liquid Glass DevTools (CDP)
  devtoolsAttach: (tabId: string) => Promise<boolean>
  devtoolsGetSnapshot: (tabId: string) => Promise<{
    console: DevToolsConsoleEntry[]
    network: DevToolsNetworkEntry[]
    pickerActive: boolean
  }>
  onDevToolsEvent: (cb: (ev: DevToolsEventPayload) => void) => () => void
  devtoolsEvalConsole: (tabId: string, expression: string) => Promise<DevToolsConsoleEntry | null>
  devtoolsClearConsole: (tabId: string) => Promise<void>
  devtoolsGetNetworkBody: (
    tabId: string,
    requestId: string
  ) => Promise<{ body: string; base64Encoded: boolean; formatted: boolean }>
  devtoolsClearNetwork: (tabId: string) => Promise<void>
  devtoolsGetDomRoot: (tabId: string, forceRefresh?: boolean) => Promise<DevToolsDomNode | null>
  devtoolsExpandDomNode: (tabId: string, nodeId: number) => Promise<DevToolsDomNode[]>
  devtoolsSearchDom: (
    tabId: string,
    query: string
  ) => Promise<{ nodeId: number; pathNodeIds: number[]; root: DevToolsDomNode | null; total: number } | null>
  devtoolsGetNodeDetails: (tabId: string, nodeId: number) => Promise<DevToolsNodeDetails | null>
  devtoolsHighlightDomNode: (tabId: string, nodeId: number | null) => Promise<void>
  devtoolsSetNodeStyle: (tabId: string, nodeId: number, styleText: string) => Promise<boolean>
  devtoolsDeleteDomNode: (tabId: string, nodeId: number) => Promise<boolean>
  devtoolsTogglePicker: (tabId: string, active: boolean) => Promise<boolean>
  devtoolsGetStorage: (tabId: string) => Promise<DevToolsStorageSnapshot>
  devtoolsDeleteStorage: (
    tabId: string,
    kind: 'cookie' | 'localStorage' | 'sessionStorage',
    key: string,
    domain?: string,
    path?: string
  ) => Promise<boolean>

  // Page extraction & AI chat
  extractPage: (tabId: string) => Promise<ExtractedPageContent>
  startChat: (payload: ChatRequestPayload) => Promise<void>
  stopChat: (requestId: string) => Promise<void>
  onChatStream: (cb: (ev: ChatStreamEvent) => void) => () => void
  onSelectionAction: (cb: (ev: SelectionActionEvent) => void) => () => void
  onOmniboxAsk: (cb: (prompt: string) => void) => () => void
  onFocusOmnibox: (cb: () => void) => () => void
  onVisionAnalyze: (cb: () => void) => () => void
  showNativeToast: (message: string, tone: string) => void
  onToast: (cb: (ev: { message: string; tone?: 'info' | 'success' | 'warn' }) => void) => () => void

  // Local MCP Server & Agent Bridge
  runMcpDiagnostics: () => Promise<import('@shared/types').McpDiagnostics>
  getAiTaskEvidence: (id: string) => Promise<string[]>
  aiFileAction: (taskId: string, id: string, action: import('@shared/ai-files').FileDecision) => Promise<void>
  getMcpStatus: () => Promise<McpServerStatus>
  onMcpStatusUpdated: (cb: (status: McpServerStatus) => void) => () => void
  rotateMcpToken: () => Promise<{ settings: LucentSettings; status: McpServerStatus }>
  clearMcpActivity: () => Promise<McpServerStatus>
  installMcpSkill: () => Promise<{ ok: boolean; path: string; message: string }>
  agentControlAction: (action: 'takeover' | 'handback' | 'stop', spaceId?: string) => Promise<void>

  // AI Power Suite (v1.1.0)
  deepResearchStart: (
    topic: string,
    opts?: { includeOpenTabs?: boolean; maxSources?: number }
  ) => Promise<{ runId: string }>
  deepResearchStop: (runId?: string) => Promise<boolean>
  onDeepResearchEvent: (cb: (ev: DeepResearchEvent) => void) => () => void
  deepResearchExportMd: (
    title: string,
    markdown: string,
    sources: DeepResearchSource[]
  ) => Promise<{ saved: boolean; filePath?: string }>

  dataExtractRun: (opts?: {
    tabId?: string
    instruction?: string
    maxPages?: number
    includeXRay?: boolean
  }) => Promise<ExtractedTableResult>
  dataExtractExport: (
    table: ExtractedTableResult,
    format: 'csv' | 'excel' | 'json' | 'markdown'
  ) => Promise<{ saved: boolean; filePath?: string }>

  watchList: () => Promise<AiWatchRule[]>
  watchUpsert: (input: {
    id?: string
    name: string
    url: string
    condition: string
    intervalMinutes: number
    enabled?: boolean
  }) => Promise<AiWatchRule>
  watchDelete: (id: string) => Promise<AiWatchRule[]>
  watchToggle: (id: string, enabled?: boolean) => Promise<AiWatchRule[]>
  watchCheckNow: (id: string) => Promise<AiWatchRule | null>
  onWatchUpdated: (cb: (rules: AiWatchRule[]) => void) => () => void

  onWorkflowUpdated: (cb: (value: WorkflowSkill[]) => void) => () => void
  workflowList: () => Promise<WorkflowSkill[]>
  workflowSave: (input: {
    id?: string
    name: string
    description?: string
    startUrl: string
    steps: WorkflowStep[]
  }) => Promise<WorkflowSkill>
  workflowDelete: (id: string) => Promise<WorkflowSkill[]>
  workflowRecordStart: (tabId?: string) => Promise<WorkflowRecordStatus>
  workflowRecordStop: (opts?: {
    save?: boolean
    name?: string
    description?: string
  }) => Promise<{ savedSkill?: WorkflowSkill; status: WorkflowRecordStatus }>
  onWorkflowRecordStatus: (cb: (status: WorkflowRecordStatus) => void) => () => void
  workflowSaveLastAutopilot: (name?: string) => Promise<WorkflowSkill | null>
  workflowRun: (
    workflowId: string,
    params?: Record<string, string>,
    tabId?: string
  ) => Promise<{ runId: string }>
  workflowStop: (runId?: string) => Promise<boolean>
  onWorkflowEvent: (cb: (ev: WorkflowRunEvent) => void) => () => void

  inlineWriterGenerate: (req: InlineWriterRequest) => Promise<{ text: string; error?: string }>
  smartFormFill: (opts?: {
    tabId?: string
    profileId?: string
    customContext?: string
  }) => Promise<SmartFormFillResult>

  videoDigestRun: (tabId?: string) => Promise<VideoDigestResult>
  videoDigestAsk: (question: string, tabId?: string) => Promise<string>
  videoSeek: (seconds: number, tabId?: string) => Promise<boolean>

  pageModList: (domain?: string) => Promise<PageVibeMod[]>
  pageModGenerate: (prompt: string, tabId?: string) => Promise<PageVibeMod>
  pageModToggle: (modId: string) => Promise<PageVibeMod[]>
  pageModDelete: (modId: string) => Promise<PageVibeMod[]>
  onPageModUpdated: (cb: (mods: PageVibeMod[]) => void) => () => void

  memoryRecallGet: (tabId?: string) => Promise<MemoryRecallMatch[]>
  onMemoryRecallUpdated: (
    cb: (payload: { tabId: string; items: MemoryRecallMatch[] }) => void
  ) => () => void

  // Ultimate Power Suite (v1.2.0 — 16 Features)
  setChromeModal: (open: boolean) => Promise<void>
  setDropShelfOpen: (open: boolean) => Promise<void>
  onOpenPowerHub: (cb: (section: PowerHubSection) => void) => () => void
  onOpenScreenshot: (cb: (mode: 'viewport' | 'fullpage') => void) => () => void
  onToggleDropShelf: (cb: () => void) => () => void
  onToggleReadAloud: (cb: () => void) => () => void

  screenshotCapture: (
    mode: 'viewport' | 'fullpage',
    tabId?: string
  ) => Promise<{
    mode: 'viewport' | 'fullpage'
    width: number
    height: number
    slices: Array<{ dataUrl: string; yOffset: number; sliceHeight: number; viewportHeight: number }>
    pageTitle: string
    pageUrl: string
  }>
  screenshotCopyImage: (dataUrl: string) => Promise<boolean>
  screenshotSaveImage: (
    dataUrl: string,
    suggestedName?: string
  ) => Promise<{ saved: boolean; filePath?: string }>

  shelfList: () => Promise<DropShelfItem[]>
  shelfAdd: (input: {
    kind: 'text' | 'url' | 'image'
    content: string
    title?: string
    sourceUrl?: string
  }) => Promise<DropShelfItem>
  shelfRemove: (id: string) => Promise<DropShelfItem[]>
  shelfClear: (onlyClipboard?: boolean) => Promise<DropShelfItem[]>
  shelfCopy: (id: string) => Promise<boolean>
  onShelfUpdated: (cb: (items: DropShelfItem[]) => void) => () => void

  tileSetLayout: (opts: {
    mode: TileLayoutMode
    tabIds?: string[]
    ratioX?: number
    ratioY?: number
  }) => Promise<void>
  tileListPresets: () => Promise<TileLayoutPreset[]>
  tileSavePreset: (input: {
    name: string
    mode: TileLayoutMode
    urls: string[]
    ratioX: number
    ratioY: number
  }) => Promise<TileLayoutPreset>
  tileDeletePreset: (id: string) => Promise<TileLayoutPreset[]>

  miniWindowOpen: (url?: string, title?: string) => Promise<boolean>
  shortcutsGet: () => Promise<CustomShortcutsConfig>
  shortcutsSave: (patch: Partial<CustomShortcutsConfig>) => Promise<CustomShortcutsConfig>

  archiveList: (query?: string) => Promise<OfflineArchiveItem[]>
  archiveSaveActive: (tabId?: string) => Promise<OfflineArchiveItem>
  archiveOpen: (id: string) => Promise<boolean>
  archiveToggleRead: (id: string) => Promise<OfflineArchiveItem[]>
  archiveDelete: (id: string) => Promise<OfflineArchiveItem[]>

  spaceProxySet: (spaceId: string, cfg: SpaceProxyConfig) => Promise<void>

  containerList: () => Promise<AccountContainer[]>
  containerUpsert: (input: {
    id?: string
    name: string
    color?: string
    icon?: string
  }) => Promise<AccountContainer>
  containerDelete: (id: string) => Promise<AccountContainer[]>
  containerOpenTab: (containerId: string, url?: string) => Promise<string>

  privacyShieldGet: () => Promise<PrivacyShieldSettings>
  privacyShieldSave: (patch: Partial<PrivacyShieldSettings>) => Promise<PrivacyShieldSettings>

  mediaSetVolume: (tabId: string, volumePercent: number) => Promise<number>
  mediaSetSpeed: (tabId: string, speed: number) => Promise<number>
  mediaGetPrefs: () => Promise<MediaTabPrefs>

  ttsExtractBlocks: (tabId?: string) => Promise<Array<{ id: number; text: string }>>
  ttsHighlightBlock: (blockId: number | null, tabId?: string) => Promise<void>

  onRssUpdated: (cb: (value: RssSnapshot) => void) => () => void
  rssList: () => Promise<RssSnapshot>
  rssAddFeed: (url: string, title?: string) => Promise<RssSnapshot>
  rssDiscoverActive: (tabId?: string) => Promise<Array<{ title: string; url: string }>>
  rssRefresh: (feedId?: string) => Promise<RssSnapshot>
  rssDeleteFeed: (feedId: string) => Promise<RssSnapshot>
  rssMarkRead: (itemId?: string) => Promise<RssSnapshot>
  rssMorningBrief: () => Promise<string>

  focusGetState: () => Promise<FocusGuardState>
  focusStart: (
    durationMinutes: number,
    ambientSound?: FocusGuardState['ambientSound']
  ) => Promise<FocusGuardState>
  focusStop: () => Promise<FocusGuardState>
  focusUpdateBlocklist: (
    domains: string[],
    ambientSound?: FocusGuardState['ambientSound']
  ) => Promise<FocusGuardState>
  focusAllowTemp: (domain: string, minutes?: number) => Promise<FocusGuardState>
  onFocusStateUpdated: (cb: (state: FocusGuardState) => void) => () => void

  apiLabReplay: (req: ApiLabReplayRequest) => Promise<ApiLabReplayResponse>
  apiLabMockList: () => Promise<ApiMockRule[]>
  apiLabMockUpsert: (
    input: Omit<ApiMockRule, 'id' | 'hitCount'> & { id?: string }
  ) => Promise<ApiMockRule>
  apiLabMockToggle: (id: string) => Promise<ApiMockRule[]>
  apiLabMockDelete: (id: string) => Promise<ApiMockRule[]>

  deviceEmulateApply: (cfg: DeviceEmulationConfig, tabId?: string) => Promise<boolean>
  deviceEmulateReset: (tabId?: string) => Promise<boolean>

  syncGetConfig: () => Promise<CloudSyncConfig>
  syncSaveConfig: (patch: Partial<CloudSyncConfig>) => Promise<CloudSyncConfig>
  syncRunNow: () => Promise<CloudSyncResult>
  syncGithubAuthStart: (clientId?: string, mode?: GithubAuthMode) => Promise<GithubDeviceAuthSession>
  syncGithubAuthCancel: () => Promise<GithubDeviceAuthSession>
  syncGithubAuthStatus: () => Promise<GithubDeviceAuthSession>
  syncGithubAuthCheck: () => Promise<void>
  syncGithubLoginToken: (
    token: string,
    customRepo?: string
  ) => Promise<{ ok: boolean; message: string; user?: GithubAccountProfile; repo?: string }>
  syncGithubLogout: () => Promise<CloudSyncConfig>
  syncListDevices: (forceRefresh?: boolean) => Promise<SyncedDeviceSnapshot[]>
  syncSendTabs: (
    req: SendTabsToDeviceRequest
  ) => Promise<{ ok: boolean; message: string; handoffId?: string; tabCount?: number; groupCount?: number }>
  syncPullDeviceTabs: (
    req: PullDeviceTabsRequest
  ) => Promise<{ ok: boolean; message: string; spaceCount?: number; groupCount?: number; tabCount?: number }>
  syncCheckHandoffNow: () => Promise<{
    ok: boolean
    receivedCount: number
    tabCount: number
    groupCount: number
    message: string
  }>
  onSyncStatusUpdated: (cb: (ev: SyncStatusEvent) => void) => () => void

  getFxRates: () => Promise<Record<string, number>>

  // In-App Auto-Updater (GitHub Releases)
  getUpdateState: () => Promise<AppUpdateState>
  checkForUpdates: () => Promise<AppUpdateState>
  downloadUpdate: () => Promise<AppUpdateState>
  cancelUpdateDownload: () => Promise<AppUpdateState>
  installUpdate: () => Promise<{ ok: boolean; error?: string }>
  onUpdateStateUpdated: (cb: (state: AppUpdateState) => void) => () => void

  // Settings
  getSettings: () => Promise<LucentSettings>
  saveSettings: (next: LucentSettings) => Promise<LucentSettings>
  onSettingsUpdated: (cb: (next: LucentSettings) => void) => () => void
  testProvider: (
    provider: 'deepseek' | 'openai' | 'ollama',
    settings: LucentSettings
  ) => Promise<{ ok: boolean; message: string }>
}

const api: LucentChromeAPI = {
  platform: process.platform,
  minimizeWindow: () => ipcRenderer.invoke(IPC.WINDOW_MINIMIZE),
  toggleMaximizeWindow: () => ipcRenderer.invoke(IPC.WINDOW_MAXIMIZE_TOGGLE),
  closeWindow: () => ipcRenderer.invoke(IPC.WINDOW_CLOSE),
  toggleFullScreen: () => ipcRenderer.invoke(IPC.WINDOW_FULLSCREEN_TOGGLE),
  newWindow: (initialUrl) => ipcRenderer.invoke(IPC.WINDOW_NEW, initialUrl),
  newIncognitoWindow: (initialUrl) => ipcRenderer.invoke(IPC.WINDOW_NEW_INCOGNITO, initialUrl),
  setSidebar: (open, width) => ipcRenderer.invoke(IPC.LAYOUT_SET_SIDEBAR, open, width),
  setLeftRailCollapsed: (collapsed) => ipcRenderer.invoke(IPC.LAYOUT_SET_LEFT_RAIL, collapsed),
  setLayoutMode: (mode) => ipcRenderer.invoke(IPC.LAYOUT_SET_MODE, mode),
  setDevTools: (opts) => ipcRenderer.invoke(IPC.LAYOUT_SET_DEVTOOLS, opts),
  resizeLayoutLive: (payload) => ipcRenderer.send(IPC.LAYOUT_RESIZE_LIVE, payload),
  openCommandPalette: () => ipcRenderer.invoke(IPC.OVERLAY_SHOW_COMMAND),
  openStudioPopover: (anchorX) => ipcRenderer.invoke(IPC.OVERLAY_SHOW_STUDIO, anchorX),
  setSceneMotion: value => ipcRenderer.invoke(IPC.SET_SCENE_MOTION, value),
  openBookmarksPopover: (anchorX, anchorY, editing) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_BOOKMARKS, anchorX, anchorY, editing),
  openDownloadsPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_DOWNLOADS, anchorX, anchorY),
  openHistoryPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_HISTORY, anchorX, anchorY),
  openMemoryPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_MEMORY, anchorX, anchorY),
  openPasswordsPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_PASSWORDS, anchorX, anchorY),
  openSiteInfoPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_SITE_INFO, anchorX, anchorY),
  openMediaPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_MEDIA, anchorX, anchorY),
  openTabsPopover: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_TABS, anchorX, anchorY),
  openGroupEditor: (groupId, anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.OVERLAY_SHOW_GROUP_EDITOR, groupId, anchorX, anchorY),
  createTabGroup: (tabId, name, color, openEditor) =>
    ipcRenderer.invoke(IPC.TAB_GROUP_CREATE, tabId, name, color, openEditor),
  updateTabGroup: (groupId, patch) => ipcRenderer.invoke(IPC.TAB_GROUP_UPDATE, groupId, patch),
  toggleTabGroupCollapsed: (groupId) =>
    ipcRenderer.invoke(IPC.TAB_GROUP_TOGGLE_COLLAPSE, groupId),
  assignTabToGroup: (tabId, groupId) =>
    ipcRenderer.invoke(IPC.TAB_GROUP_ASSIGN_TAB, tabId, groupId),
  createTabInGroup: (groupId, url) => ipcRenderer.invoke(IPC.TAB_GROUP_NEW_TAB, groupId, url),
  ungroupTabs: (groupId) => ipcRenderer.invoke(IPC.TAB_GROUP_UNGROUP, groupId),
  closeTabGroup: (groupId) => ipcRenderer.invoke(IPC.TAB_GROUP_CLOSE, groupId),
  hibernateTabGroup: (groupId) => ipcRenderer.invoke(IPC.TAB_GROUP_HIBERNATE, groupId),
  autoGroupTabsByDomain: () => ipcRenderer.invoke(IPC.TAB_GROUP_AUTO_BY_DOMAIN),
  deduplicateTabs: () => ipcRenderer.invoke(IPC.TAB_DEDUPLICATE),
  setSpacesOverview: (open) => ipcRenderer.invoke(IPC.SPACES_SET_OVERVIEW, open),
  setOverviewMode: (mode) => ipcRenderer.invoke(IPC.SPACES_SET_OVERVIEW_MODE, mode),
  createSpace: (opts) => ipcRenderer.invoke(IPC.SPACES_CREATE, opts),
  switchSpace: (spaceId, closeOverview = true) =>
    ipcRenderer.invoke(IPC.SPACES_SWITCH, spaceId, closeOverview),
  renameSpace: (spaceId, name) => ipcRenderer.invoke(IPC.SPACES_RENAME, spaceId, name),
  closeSpace: (spaceId) => ipcRenderer.invoke(IPC.SPACES_CLOSE, spaceId),
  hibernateSpace: (spaceId) => ipcRenderer.invoke(IPC.SPACES_HIBERNATE, spaceId),
  setSpaceAttention: (spaceId, needsAttention, label) =>
    ipcRenderer.invoke(IPC.SPACES_SET_ATTENTION, spaceId, needsAttention, label),
  getSpaceThumbnails: () => ipcRenderer.invoke(IPC.SPACES_GET_THUMBNAILS),
  onSpaceThumbnailUpdated: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      ev: { spaceId: string; dataUrl: string }
    ): void => cb(ev)
    ipcRenderer.on(IPC.SPACES_THUMBNAIL_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.SPACES_THUMBNAIL_UPDATED, handler)
  },
  onSpacesAltCycle: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.SPACES_ALT_CYCLE, handler)
    return () => ipcRenderer.removeListener(IPC.SPACES_ALT_CYCLE, handler)
  },
  onSpacesAltRelease: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.SPACES_ALT_RELEASE, handler)
    return () => ipcRenderer.removeListener(IPC.SPACES_ALT_RELEASE, handler)
  },
  revealHeader: () => ipcRenderer.send('chrome:reveal-header'),
  previewTab: anchor => ipcRenderer.send('chrome:preview-tab', anchor),
  cityWeather: city => ipcRenderer.invoke('chrome:city-weather', city),
  getTabThumbnail: id => ipcRenderer.invoke(IPC.TABS_GET_THUMBNAILS, id),
  getTabThumbnails: () => ipcRenderer.invoke(IPC.TABS_GET_THUMBNAILS),
  onTabThumbnailUpdated: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      ev: { tabId: string; dataUrl: string }
    ): void => cb(ev)
    ipcRenderer.on(IPC.TABS_THUMBNAIL_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.TABS_THUMBNAIL_UPDATED, handler)
  },
  batchCloseTabs: (tabIds) => ipcRenderer.invoke(IPC.TABS_BATCH_CLOSE, tabIds),
  batchHibernateTabs: (tabIds) => ipcRenderer.invoke(IPC.TABS_BATCH_HIBERNATE, tabIds),
  batchGroupTabs: (tabIds, opts) => ipcRenderer.invoke(IPC.TABS_BATCH_GROUP, tabIds, opts),
  batchMoveTabsToSpace: (tabIds, targetSpaceId) =>
    ipcRenderer.invoke(IPC.TABS_BATCH_MOVE_SPACE, tabIds, targetSpaceId),

  setSplitView: (opts) => ipcRenderer.invoke(IPC.SPLIT_SET, opts),
  swapSplitView: () => ipcRenderer.invoke(IPC.SPLIT_SWAP),
  closeSplitView: () => ipcRenderer.invoke(IPC.SPLIT_CLOSE),
  openPeek: (url) => ipcRenderer.invoke(IPC.PEEK_OPEN, url),
  closePeek: () => ipcRenderer.invoke(IPC.PEEK_CLOSE),
  promotePeekToTab: () => ipcRenderer.invoke(IPC.PEEK_PROMOTE),
  reloadPeek: () => ipcRenderer.invoke(IPC.PEEK_RELOAD),

  listSessionTemplates: () => ipcRenderer.invoke(IPC.SESSION_TEMPLATES_LIST),
  saveSessionTemplate: (name) => ipcRenderer.invoke(IPC.SESSION_TEMPLATES_SAVE, name),
  applySessionTemplate: (id) => ipcRenderer.invoke(IPC.SESSION_TEMPLATES_APPLY, id),
  deleteSessionTemplate: (id) => ipcRenderer.invoke(IPC.SESSION_TEMPLATES_DELETE, id),
  toggleAdBlockForSite: (host) => ipcRenderer.invoke(IPC.ADBLOCK_TOGGLE_SITE, host),

  toggleReaderMode: (tabId) => ipcRenderer.invoke(IPC.PAGE_TOGGLE_READER, tabId),
  toggleBilingualTranslate: (tabId, opts) =>
    ipcRenderer.invoke(IPC.PAGE_TOGGLE_TRANSLATE, tabId, opts),
  getTranslationCacheStats: () => ipcRenderer.invoke(IPC.TRANSLATE_CACHE_STATS),
  clearTranslationCache: () => ipcRenderer.invoke(IPC.TRANSLATE_CACHE_CLEAR),

  searchSemanticMemory: (query, limit) => ipcRenderer.invoke(IPC.SEMANTIC_SEARCH, query, limit),
  getSemanticMemoryStats: () => ipcRenderer.invoke(IPC.SEMANTIC_STATS),
  clearSemanticMemory: () => ipcRenderer.invoke(IPC.SEMANTIC_CLEAR),

  startAutopilot: (goal, tabId) => ipcRenderer.invoke(IPC.AUTOPILOT_START, goal, tabId),
  stopAutopilot: (runId) => ipcRenderer.invoke(IPC.AUTOPILOT_STOP, runId),
  onAutopilotEvent: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: AutopilotStepEvent): void => cb(ev)
    ipcRenderer.on(IPC.AUTOPILOT_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.AUTOPILOT_EVENT, handler)
  },

  listNotes: () => ipcRenderer.invoke(IPC.NOTES_LIST),
  createNote: (input) => ipcRenderer.invoke(IPC.NOTES_CREATE, input),
  updateNote: (id, patch) => ipcRenderer.invoke(IPC.NOTES_UPDATE, id, patch),
  deleteNote: (id) => ipcRenderer.invoke(IPC.NOTES_DELETE, id),
  onNotesUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, items: ClipNoteItem[]): void => cb(items)
    ipcRenderer.on(IPC.NOTES_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.NOTES_UPDATED, handler)
  },
  getMemoryMetrics: () => ipcRenderer.invoke(IPC.MEMORY_GET_METRICS),
  boostMemory: () => ipcRenderer.invoke(IPC.MEMORY_BOOST),
  hibernateTab: (tabId) => ipcRenderer.invoke(IPC.TAB_HIBERNATE, tabId),
  hibernateBackgroundTabs: () => ipcRenderer.invoke(IPC.TAB_HIBERNATE_OTHERS),
  getState: () => ipcRenderer.invoke(IPC.STATE_GET),
  onStateUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: BrowserStateSnapshot): void => cb(state)
    ipcRenderer.on(IPC.STATE_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.STATE_UPDATED, handler)
  },
  onAiTasksUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, tasks: AiTask[]): void => cb(tasks)
    ipcRenderer.on(IPC.AI_TASKS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.AI_TASKS_UPDATED, handler)
  },

  createTab: (url, activate = true) => ipcRenderer.invoke(IPC.TAB_CREATE, url, activate),
  switchTab: (tabId) => ipcRenderer.invoke(IPC.TAB_SWITCH, tabId),
  closeTab: (tabId) => ipcRenderer.invoke(IPC.TAB_CLOSE, tabId),
  closeOtherTabs: (tabId) => ipcRenderer.invoke(IPC.TAB_CLOSE_OTHERS, tabId),
  closeTabsToRight: (tabId) => ipcRenderer.invoke(IPC.TAB_CLOSE_RIGHT, tabId),
  duplicateTab: (tabId) => ipcRenderer.invoke(IPC.TAB_DUPLICATE, tabId),
  togglePinTab: (tabId) => ipcRenderer.invoke(IPC.TAB_TOGGLE_PIN, tabId),
  toggleMuteTab: (tabId) => ipcRenderer.invoke(IPC.TAB_TOGGLE_MUTE, tabId),
  reopenClosedTab: () => ipcRenderer.invoke(IPC.TAB_REOPEN_CLOSED),
  reorderTab: (tabId, targetTabId, position, targetGroupId) =>
    ipcRenderer.invoke(IPC.TAB_REORDER, tabId, targetTabId, position, targetGroupId),
  detachTabToNewWindow: (tabId) => ipcRenderer.invoke(IPC.TAB_DETACH_WINDOW, tabId),
  cycleTab: (direction) => ipcRenderer.invoke(IPC.TAB_CYCLE, direction),
  switchTabByIndex: (oneBasedIndex) => ipcRenderer.invoke(IPC.TAB_SWITCH_INDEX, oneBasedIndex),
  savePageAs: (tabId) => ipcRenderer.invoke(IPC.TAB_SAVE_AS, tabId),
  exportPageToPdf: (tabId) => ipcRenderer.invoke(IPC.TAB_EXPORT_PDF, tabId),
  viewPageSource: (tabId) => ipcRenderer.invoke(IPC.TAB_VIEW_SOURCE, tabId),
  togglePictureInPicture: (tabId) => ipcRenderer.invoke(IPC.TAB_TOGGLE_PIP, tabId),
  navigationHint: (kind, value) => ipcRenderer.send(IPC.NAVIGATION_HINT, kind, value),
  newTabMatches: (tabId, query, phase) => ipcRenderer.invoke(IPC.NEW_TAB_MATCHES, tabId, query, phase),
  getOmniboxSuggestions: (query) => ipcRenderer.invoke(IPC.OMNIBOX_SUGGEST, query),
  showOmniboxSuggest: (payload) => ipcRenderer.send(IPC.OMNIBOX_SHOW_SUGGEST, payload),
  hideOmniboxSuggest: () => ipcRenderer.send(IPC.OMNIBOX_HIDE_SUGGEST),
  showTabContextMenu: (tabId, x, y) => ipcRenderer.invoke(IPC.TAB_CONTEXT_MENU, tabId, x, y),
  showBrowserAppMenu: (anchorX, anchorY) =>
    ipcRenderer.invoke(IPC.BROWSER_APP_MENU, anchorX, anchorY),
  navigate: (tabId, url) => ipcRenderer.invoke(IPC.TAB_NAVIGATE, tabId, url),
  submitOmnibox: (input) => ipcRenderer.invoke(IPC.TAB_OMNIBOX_SUBMIT, input),
  goBack: (tabId) => ipcRenderer.invoke(IPC.TAB_BACK, tabId),
  goForward: (tabId) => ipcRenderer.invoke(IPC.TAB_FORWARD, tabId),
  reload: (tabId) => ipcRenderer.invoke(IPC.TAB_RELOAD, tabId),
  stop: (tabId) => ipcRenderer.invoke(IPC.TAB_STOP, tabId),
  openDevTools: (tabId, panelTab) => ipcRenderer.invoke(IPC.TAB_DEVTOOLS, tabId, panelTab),
  openNativeDevTools: (tabId) => ipcRenderer.invoke(IPC.TAB_DEVTOOLS_NATIVE, tabId),
  printPage: (tabId) => ipcRenderer.invoke(IPC.TAB_PRINT, tabId),
  zoomTab: (action, tabId) => ipcRenderer.invoke(IPC.TAB_ZOOM, action, tabId),
  openFindBar: () => ipcRenderer.invoke(IPC.FIND_OPEN),

  listBookmarks: () => ipcRenderer.invoke(IPC.BOOKMARKS_LIST),
  toggleBookmark: (url, title, favicon, folder) =>
    ipcRenderer.invoke(IPC.BOOKMARKS_TOGGLE, url, title, favicon, folder),
  removeBookmark: (id) => ipcRenderer.invoke(IPC.BOOKMARKS_REMOVE, id),
  updateBookmark: (id, patch) => ipcRenderer.invoke(IPC.BOOKMARKS_UPDATE, id, patch),
  importBookmarksHtml: (html) => ipcRenderer.invoke(IPC.BOOKMARKS_IMPORT_HTML, html),
  exportBookmarksHtml: () => ipcRenderer.invoke(IPC.BOOKMARKS_EXPORT_HTML),
  toggleBookmarksBar: () => ipcRenderer.invoke(IPC.BOOKMARKS_BAR_TOGGLE),
  onBookmarksUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, items: BookmarkItem[]): void => cb(items)
    ipcRenderer.on(IPC.BOOKMARKS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.BOOKMARKS_UPDATED, handler)
  },

  listHistory: (query) => ipcRenderer.invoke(IPC.HISTORY_LIST, query),
  removeHistory: (id) => ipcRenderer.invoke(IPC.HISTORY_REMOVE, id),
  clearHistory: () => ipcRenderer.invoke(IPC.HISTORY_CLEAR),

  listDownloads: () => ipcRenderer.invoke(IPC.DOWNLOADS_LIST),
  onDownloadsUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, items: DownloadItemInfo[]): void => cb(items)
    ipcRenderer.on(IPC.DOWNLOADS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.DOWNLOADS_UPDATED, handler)
  },
  togglePauseDownload: (id) => ipcRenderer.invoke(IPC.DOWNLOADS_PAUSE_TOGGLE, id),
  cancelDownload: (id) => ipcRenderer.invoke(IPC.DOWNLOADS_CANCEL, id),
  openDownloadedFile: (savePath) => ipcRenderer.invoke(IPC.DOWNLOADS_OPEN_FILE, savePath),
  showDownloadInFolder: (savePath) => ipcRenderer.invoke(IPC.DOWNLOADS_SHOW_FOLDER, savePath),
  clearFinishedDownloads: () => ipcRenderer.invoke(IPC.DOWNLOADS_CLEAR_FINISHED),
  openDownloadsDir: () => ipcRenderer.invoke(IPC.DOWNLOADS_OPEN_DIR),

  clearBrowsingData: (opts) => ipcRenderer.invoke(IPC.PRIVACY_CLEAR_DATA, opts),

  vaultGetStatus: () => ipcRenderer.invoke(IPC.VAULT_STATUS),
  vaultList: (query, spaceId) => ipcRenderer.invoke(IPC.VAULT_LIST, query, spaceId),
  vaultUpsert: (input) => ipcRenderer.invoke(IPC.VAULT_UPSERT, input),
  vaultDelete: (id) => ipcRenderer.invoke(IPC.VAULT_DELETE, id),
  vaultReveal: (id) => ipcRenderer.invoke(IPC.VAULT_REVEAL, id),
  vaultGetTotpCode: (id) => ipcRenderer.invoke(IPC.VAULT_TOTP_CODE, id),
  vaultPreviewTotp: (rawSecret) => ipcRenderer.invoke(IPC.VAULT_TOTP_PREVIEW, rawSecret),
  vaultGeneratePassword: (opts) => ipcRenderer.invoke(IPC.VAULT_GENERATE_PASSWORD, opts),
  vaultSetMasterPassword: (newPassword, currentPassword) =>
    ipcRenderer.invoke(IPC.VAULT_SET_MASTER_PASSWORD, newPassword, currentPassword),
  vaultUnlock: (masterPassword) => ipcRenderer.invoke(IPC.VAULT_UNLOCK, masterPassword),
  vaultLock: () => ipcRenderer.invoke(IPC.VAULT_LOCK),
  vaultSetAutoLock: (minutes) => ipcRenderer.invoke(IPC.VAULT_SET_AUTO_LOCK, minutes),
  vaultRemoveNeverSave: (host) => ipcRenderer.invoke(IPC.VAULT_REMOVE_NEVER_SAVE, host),
  vaultImportCsv: (csvText) => ipcRenderer.invoke(IPC.VAULT_IMPORT_CSV, csvText),
  vaultExportCsv: () => ipcRenderer.invoke(IPC.VAULT_EXPORT_CSV),
  vaultFillActive: (id, includeTotp) => ipcRenderer.invoke(IPC.VAULT_FILL_ACTIVE, id, includeTotp),
  onVaultUpdated: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.VAULT_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.VAULT_UPDATED, handler)
  },

  onAutofillUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, value: AutofillProfileItem[]): void => cb(value)
    ipcRenderer.on(IPC.AUTOFILL_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.AUTOFILL_UPDATED, handler)
  },
  autofillList: () => ipcRenderer.invoke(IPC.AUTOFILL_LIST),
  autofillUpsert: (input) => ipcRenderer.invoke(IPC.AUTOFILL_UPSERT, input),
  autofillDelete: (id) => ipcRenderer.invoke(IPC.AUTOFILL_DELETE, id),
  autofillFillActive: (id) => ipcRenderer.invoke(IPC.AUTOFILL_FILL_ACTIVE, id),

  extensionsList: () => ipcRenderer.invoke(IPC.EXTENSIONS_LIST),
  extensionsInstallDialog: () => ipcRenderer.invoke(IPC.EXTENSIONS_INSTALL_DIALOG),
  extensionsInstallPath: (dirPath) => ipcRenderer.invoke(IPC.EXTENSIONS_INSTALL_PATH, dirPath),
  extensionsToggle: (idOrPath, enabled) =>
    ipcRenderer.invoke(IPC.EXTENSIONS_TOGGLE, idOrPath, enabled),
  extensionsRemove: (idOrPath) => ipcRenderer.invoke(IPC.EXTENSIONS_REMOVE, idOrPath),
  extensionsOpenPopup: (extensionId) => ipcRenderer.invoke(IPC.EXTENSIONS_OPEN_POPUP, extensionId),
  onExtensionsUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, items: ChromeExtensionInfo[]): void =>
      cb(items)
    ipcRenderer.on(IPC.EXTENSIONS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.EXTENSIONS_UPDATED, handler)
  },

  getDefaultBrowserStatus: () => ipcRenderer.invoke(IPC.APP_DEFAULT_BROWSER_STATUS),
  setAsDefaultBrowser: () => ipcRenderer.invoke(IPC.APP_SET_DEFAULT_BROWSER),

  toggleXRay: (tabId, enabled) => ipcRenderer.invoke(IPC.XRAY_TOGGLE, tabId, enabled),
  getXRayItems: (tabId) => ipcRenderer.invoke(IPC.XRAY_GET_ITEMS, tabId),
  clearXRay: (tabId) => ipcRenderer.invoke(IPC.XRAY_CLEAR, tabId),

  devtoolsAttach: (tabId) => ipcRenderer.invoke(IPC.DEVTOOLS_ATTACH, tabId),
  devtoolsGetSnapshot: (tabId) => ipcRenderer.invoke(IPC.DEVTOOLS_SNAPSHOT, tabId),
  onDevToolsEvent: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: DevToolsEventPayload): void => cb(ev)
    ipcRenderer.on(IPC.DEVTOOLS_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.DEVTOOLS_EVENT, handler)
  },
  devtoolsEvalConsole: (tabId, expression) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_CONSOLE_EVAL, tabId, expression),
  devtoolsClearConsole: (tabId) => ipcRenderer.invoke(IPC.DEVTOOLS_CONSOLE_CLEAR, tabId),
  devtoolsGetNetworkBody: (tabId, requestId) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_NETWORK_BODY, tabId, requestId),
  devtoolsClearNetwork: (tabId) => ipcRenderer.invoke(IPC.DEVTOOLS_NETWORK_CLEAR, tabId),
  devtoolsGetDomRoot: (tabId, forceRefresh) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_ROOT, tabId, forceRefresh),
  devtoolsExpandDomNode: (tabId, nodeId) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_EXPAND, tabId, nodeId),
  devtoolsSearchDom: (tabId, query) => ipcRenderer.invoke(IPC.DEVTOOLS_DOM_SEARCH, tabId, query),
  devtoolsGetNodeDetails: (tabId, nodeId) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_DETAILS, tabId, nodeId),
  devtoolsHighlightDomNode: (tabId, nodeId) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_HIGHLIGHT, tabId, nodeId),
  devtoolsSetNodeStyle: (tabId, nodeId, styleText) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_SET_STYLE, tabId, nodeId, styleText),
  devtoolsDeleteDomNode: (tabId, nodeId) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_DOM_DELETE, tabId, nodeId),
  devtoolsTogglePicker: (tabId, active) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_PICKER_TOGGLE, tabId, active),
  devtoolsGetStorage: (tabId) => ipcRenderer.invoke(IPC.DEVTOOLS_STORAGE_GET, tabId),
  devtoolsDeleteStorage: (tabId, kind, key, domain, path) =>
    ipcRenderer.invoke(IPC.DEVTOOLS_STORAGE_DELETE, tabId, kind, key, domain, path),

  extractPage: (tabId) => ipcRenderer.invoke(IPC.PAGE_EXTRACT, tabId),
  startChat: (payload) => ipcRenderer.invoke(IPC.AI_CHAT_START, payload),
  stopChat: (requestId) => ipcRenderer.invoke(IPC.AI_CHAT_STOP, requestId),
  onChatStream: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: ChatStreamEvent): void => cb(ev)
    ipcRenderer.on(IPC.AI_CHAT_STREAM, handler)
    return () => ipcRenderer.removeListener(IPC.AI_CHAT_STREAM, handler)
  },
  onSelectionAction: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: SelectionActionEvent): void => cb(ev)
    ipcRenderer.on(IPC.CHROME_SELECTION_ACTION, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_SELECTION_ACTION, handler)
  },
  onOmniboxAsk: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, prompt: string): void => cb(prompt)
    ipcRenderer.on(IPC.CHROME_OMNIBOX_ASK, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_OMNIBOX_ASK, handler)
  },
  onFocusOmnibox: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.CHROME_FOCUS_OMNIBOX, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_FOCUS_OMNIBOX, handler)
  },
  onVisionAnalyze: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.CHROME_VISION_ANALYZE, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_VISION_ANALYZE, handler)
  },
  showNativeToast: (message, tone) => ipcRenderer.send('chrome:native-toast', message, tone),
  onToast: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      ev: { message: string; tone?: 'info' | 'success' | 'warn' }
    ): void => cb(ev)
    ipcRenderer.on(IPC.CHROME_TOAST, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_TOAST, handler)
  },

  runMcpDiagnostics: () => ipcRenderer.invoke(IPC.MCP_RUN_DIAGNOSTICS),
  getAiTaskEvidence: (id: string) => ipcRenderer.invoke(IPC.AI_TASK_EVIDENCE, id),
  aiFileAction: (taskId, id, action) => ipcRenderer.invoke(IPC.AI_FILE_ACTION, taskId, id, action),
  getMcpStatus: () => ipcRenderer.invoke(IPC.MCP_STATUS),
  onMcpStatusUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, status: McpServerStatus): void => cb(status)
    ipcRenderer.on(IPC.MCP_STATUS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.MCP_STATUS_UPDATED, handler)
  },
  rotateMcpToken: () => ipcRenderer.invoke(IPC.MCP_ROTATE_TOKEN),
  clearMcpActivity: () => ipcRenderer.invoke(IPC.MCP_CLEAR_ACTIVITY),
  installMcpSkill: () => ipcRenderer.invoke(IPC.MCP_INSTALL_SKILL),
  agentControlAction: (action, spaceId) =>
    ipcRenderer.invoke(IPC.AGENT_CONTROL_ACTION, action, spaceId),

  deepResearchStart: (topic, opts) => ipcRenderer.invoke(IPC.DEEP_RESEARCH_START, topic, opts),
  deepResearchStop: (runId) => ipcRenderer.invoke(IPC.DEEP_RESEARCH_STOP, runId),
  onDeepResearchEvent: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: DeepResearchEvent): void => cb(ev)
    ipcRenderer.on(IPC.DEEP_RESEARCH_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.DEEP_RESEARCH_EVENT, handler)
  },
  deepResearchExportMd: (title, markdown, sources) =>
    ipcRenderer.invoke(IPC.DEEP_RESEARCH_EXPORT_MD, title, markdown, sources),

  dataExtractRun: (opts) => ipcRenderer.invoke(IPC.DATA_EXTRACT_RUN, opts),
  dataExtractExport: (table, format) => ipcRenderer.invoke(IPC.DATA_EXTRACT_EXPORT, table, format),

  watchList: () => ipcRenderer.invoke(IPC.WATCH_LIST),
  watchUpsert: (input) => ipcRenderer.invoke(IPC.WATCH_UPSERT, input),
  watchDelete: (id) => ipcRenderer.invoke(IPC.WATCH_DELETE, id),
  watchToggle: (id, enabled) => ipcRenderer.invoke(IPC.WATCH_TOGGLE, id, enabled),
  watchCheckNow: (id) => ipcRenderer.invoke(IPC.WATCH_CHECK_NOW, id),
  onWatchUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, rules: AiWatchRule[]): void => cb(rules)
    ipcRenderer.on(IPC.WATCH_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.WATCH_UPDATED, handler)
  },

  onWorkflowUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, value: WorkflowSkill[]): void => cb(value)
    ipcRenderer.on(IPC.WORKFLOW_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.WORKFLOW_UPDATED, handler)
  },
  workflowList: () => ipcRenderer.invoke(IPC.WORKFLOW_LIST),
  workflowSave: (input) => ipcRenderer.invoke(IPC.WORKFLOW_SAVE, input),
  workflowDelete: (id) => ipcRenderer.invoke(IPC.WORKFLOW_DELETE, id),
  workflowRecordStart: (tabId) => ipcRenderer.invoke(IPC.WORKFLOW_RECORD_START, tabId),
  workflowRecordStop: (opts) => ipcRenderer.invoke(IPC.WORKFLOW_RECORD_STOP, opts),
  onWorkflowRecordStatus: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, status: WorkflowRecordStatus): void => cb(status)
    ipcRenderer.on(IPC.WORKFLOW_RECORD_STATUS, handler)
    return () => ipcRenderer.removeListener(IPC.WORKFLOW_RECORD_STATUS, handler)
  },
  workflowSaveLastAutopilot: (name) => ipcRenderer.invoke(IPC.WORKFLOW_SAVE_LAST_AUTOPILOT, name),
  workflowRun: (workflowId, params, tabId) =>
    ipcRenderer.invoke(IPC.WORKFLOW_RUN, workflowId, params, tabId),
  workflowStop: (runId) => ipcRenderer.invoke(IPC.WORKFLOW_STOP, runId),
  onWorkflowEvent: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: WorkflowRunEvent): void => cb(ev)
    ipcRenderer.on(IPC.WORKFLOW_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.WORKFLOW_EVENT, handler)
  },

  inlineWriterGenerate: (req) => ipcRenderer.invoke(IPC.INLINE_WRITER_GENERATE, req),
  smartFormFill: (opts) => ipcRenderer.invoke(IPC.SMART_FORM_FILL, opts),

  videoDigestRun: (tabId) => ipcRenderer.invoke(IPC.VIDEO_DIGEST_RUN, tabId),
  videoDigestAsk: (question, tabId) => ipcRenderer.invoke(IPC.VIDEO_DIGEST_ASK, question, tabId),
  videoSeek: (seconds, tabId) => ipcRenderer.invoke(IPC.VIDEO_SEEK, seconds, tabId),

  pageModList: (domain) => ipcRenderer.invoke(IPC.PAGE_MOD_LIST, domain),
  pageModGenerate: (prompt, tabId) => ipcRenderer.invoke(IPC.PAGE_MOD_GENERATE, prompt, tabId),
  pageModToggle: (modId) => ipcRenderer.invoke(IPC.PAGE_MOD_TOGGLE, modId),
  pageModDelete: (modId) => ipcRenderer.invoke(IPC.PAGE_MOD_DELETE, modId),
  onPageModUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, mods: PageVibeMod[]): void => cb(mods)
    ipcRenderer.on(IPC.PAGE_MOD_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.PAGE_MOD_UPDATED, handler)
  },

  memoryRecallGet: (tabId) => ipcRenderer.invoke(IPC.MEMORY_RECALL_GET, tabId),
  onMemoryRecallUpdated: (cb) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: { tabId: string; items: MemoryRecallMatch[] }
    ): void => cb(payload)
    ipcRenderer.on(IPC.MEMORY_RECALL_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.MEMORY_RECALL_UPDATED, handler)
  },

  setChromeModal: (open) => ipcRenderer.invoke(IPC.LAYOUT_SET_CHROME_MODAL, open),
  setDropShelfOpen: (open) => ipcRenderer.invoke(IPC.LAYOUT_SET_DROP_SHELF, open),
  onOpenPowerHub: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, section: PowerHubSection): void => cb(section)
    ipcRenderer.on(IPC.CHROME_OPEN_POWER_HUB, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_OPEN_POWER_HUB, handler)
  },
  onOpenScreenshot: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, mode: 'viewport' | 'fullpage'): void => cb(mode)
    ipcRenderer.on(IPC.CHROME_OPEN_SCREENSHOT, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_OPEN_SCREENSHOT, handler)
  },
  onToggleDropShelf: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.CHROME_TOGGLE_DROP_SHELF, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_TOGGLE_DROP_SHELF, handler)
  },
  onToggleReadAloud: (cb) => {
    const handler = (): void => cb()
    ipcRenderer.on(IPC.CHROME_TOGGLE_READ_ALOUD, handler)
    return () => ipcRenderer.removeListener(IPC.CHROME_TOGGLE_READ_ALOUD, handler)
  },

  screenshotCapture: (mode, tabId) => ipcRenderer.invoke(IPC.SCREENSHOT_CAPTURE, mode, tabId),
  screenshotCopyImage: (dataUrl) => ipcRenderer.invoke(IPC.SCREENSHOT_COPY_IMAGE, dataUrl),
  screenshotSaveImage: (dataUrl, suggestedName) =>
    ipcRenderer.invoke(IPC.SCREENSHOT_SAVE_IMAGE, dataUrl, suggestedName),

  shelfList: () => ipcRenderer.invoke(IPC.SHELF_LIST),
  shelfAdd: (input) => ipcRenderer.invoke(IPC.SHELF_ADD, input),
  shelfRemove: (id) => ipcRenderer.invoke(IPC.SHELF_REMOVE, id),
  shelfClear: (onlyClipboard) => ipcRenderer.invoke(IPC.SHELF_CLEAR, onlyClipboard),
  shelfCopy: (id) => ipcRenderer.invoke(IPC.SHELF_COPY, id),
  onShelfUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, items: DropShelfItem[]): void => cb(items)
    ipcRenderer.on(IPC.SHELF_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.SHELF_UPDATED, handler)
  },

  tileSetLayout: (opts) => ipcRenderer.invoke(IPC.TILE_SET_LAYOUT, opts),
  tileListPresets: () => ipcRenderer.invoke(IPC.TILE_LIST_PRESETS),
  tileSavePreset: (input) => ipcRenderer.invoke(IPC.TILE_SAVE_PRESET, input),
  tileDeletePreset: (id) => ipcRenderer.invoke(IPC.TILE_DELETE_PRESET, id),

  miniWindowOpen: (url, title) => ipcRenderer.invoke(IPC.MINI_WINDOW_OPEN, url, title),
  shortcutsGet: () => ipcRenderer.invoke(IPC.SHORTCUTS_GET),
  shortcutsSave: (patch) => ipcRenderer.invoke(IPC.SHORTCUTS_SAVE, patch),

  archiveList: (query) => ipcRenderer.invoke(IPC.ARCHIVE_LIST, query),
  archiveSaveActive: (tabId) => ipcRenderer.invoke(IPC.ARCHIVE_SAVE_ACTIVE, tabId),
  archiveOpen: (id) => ipcRenderer.invoke(IPC.ARCHIVE_OPEN, id),
  archiveToggleRead: (id) => ipcRenderer.invoke(IPC.ARCHIVE_TOGGLE_READ, id),
  archiveDelete: (id) => ipcRenderer.invoke(IPC.ARCHIVE_DELETE, id),

  spaceProxySet: (spaceId, cfg) => ipcRenderer.invoke(IPC.SPACE_PROXY_SET, spaceId, cfg),

  containerList: () => ipcRenderer.invoke(IPC.CONTAINER_LIST),
  containerUpsert: (input) => ipcRenderer.invoke(IPC.CONTAINER_UPSERT, input),
  containerDelete: (id) => ipcRenderer.invoke(IPC.CONTAINER_DELETE, id),
  containerOpenTab: (containerId, url) => ipcRenderer.invoke(IPC.CONTAINER_OPEN_TAB, containerId, url),

  privacyShieldGet: () => ipcRenderer.invoke(IPC.PRIVACY_SHIELD_GET),
  privacyShieldSave: (patch) => ipcRenderer.invoke(IPC.PRIVACY_SHIELD_SAVE, patch),

  mediaSetVolume: (tabId, volumePercent) =>
    ipcRenderer.invoke(IPC.MEDIA_SET_VOLUME, tabId, volumePercent),
  mediaSetSpeed: (tabId, speed) => ipcRenderer.invoke(IPC.MEDIA_SET_SPEED, tabId, speed),
  mediaGetPrefs: () => ipcRenderer.invoke(IPC.MEDIA_GET_PREFS),

  ttsExtractBlocks: (tabId) => ipcRenderer.invoke(IPC.TTS_EXTRACT_BLOCKS, tabId),
  ttsHighlightBlock: (blockId, tabId) => ipcRenderer.invoke(IPC.TTS_HIGHLIGHT_BLOCK, blockId, tabId),

  onRssUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, value: RssSnapshot): void => cb(value)
    ipcRenderer.on(IPC.RSS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.RSS_UPDATED, handler)
  },
  rssList: () => ipcRenderer.invoke(IPC.RSS_LIST),
  rssAddFeed: (url, title) => ipcRenderer.invoke(IPC.RSS_ADD_FEED, url, title),
  rssDiscoverActive: (tabId) => ipcRenderer.invoke(IPC.RSS_DISCOVER_ACTIVE, tabId),
  rssRefresh: (feedId) => ipcRenderer.invoke(IPC.RSS_REFRESH, feedId),
  rssDeleteFeed: (feedId) => ipcRenderer.invoke(IPC.RSS_DELETE_FEED, feedId),
  rssMarkRead: (itemId) => ipcRenderer.invoke(IPC.RSS_MARK_READ, itemId),
  rssMorningBrief: () => ipcRenderer.invoke(IPC.RSS_MORNING_BRIEF),

  focusGetState: () => ipcRenderer.invoke(IPC.FOCUS_GET_STATE),
  focusStart: (durationMinutes, ambientSound) =>
    ipcRenderer.invoke(IPC.FOCUS_START, durationMinutes, ambientSound),
  focusStop: () => ipcRenderer.invoke(IPC.FOCUS_STOP),
  focusUpdateBlocklist: (domains, ambientSound) =>
    ipcRenderer.invoke(IPC.FOCUS_UPDATE_BLOCKLIST, domains, ambientSound),
  focusAllowTemp: (domain, minutes) => ipcRenderer.invoke(IPC.FOCUS_ALLOW_TEMP, domain, minutes),
  onFocusStateUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, st: FocusGuardState): void => cb(st)
    ipcRenderer.on(IPC.FOCUS_STATE_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.FOCUS_STATE_UPDATED, handler)
  },

  apiLabReplay: (req) => ipcRenderer.invoke(IPC.API_LAB_REPLAY, req),
  apiLabMockList: () => ipcRenderer.invoke(IPC.API_LAB_MOCK_LIST),
  apiLabMockUpsert: (input) => ipcRenderer.invoke(IPC.API_LAB_MOCK_UPSERT, input),
  apiLabMockToggle: (id) => ipcRenderer.invoke(IPC.API_LAB_MOCK_TOGGLE, id),
  apiLabMockDelete: (id) => ipcRenderer.invoke(IPC.API_LAB_MOCK_DELETE, id),

  deviceEmulateApply: (cfg, tabId) => ipcRenderer.invoke(IPC.DEVICE_EMULATE_APPLY, cfg, tabId),
  deviceEmulateReset: (tabId) => ipcRenderer.invoke(IPC.DEVICE_EMULATE_RESET, tabId),

  syncGetConfig: () => ipcRenderer.invoke(IPC.SYNC_GET_CONFIG),
  syncSaveConfig: (patch) => ipcRenderer.invoke(IPC.SYNC_SAVE_CONFIG, patch),
  syncRunNow: () => ipcRenderer.invoke(IPC.SYNC_RUN_NOW),
  syncGithubAuthStart: (clientId, mode) =>
    ipcRenderer.invoke(IPC.SYNC_GITHUB_AUTH_START, clientId, mode),
  syncGithubAuthCancel: () => ipcRenderer.invoke(IPC.SYNC_GITHUB_AUTH_CANCEL),
  syncGithubAuthStatus: () => ipcRenderer.invoke(IPC.SYNC_GITHUB_AUTH_STATUS),
  syncGithubAuthCheck: () => ipcRenderer.invoke(IPC.SYNC_GITHUB_AUTH_CHECK),
  syncGithubLoginToken: (token, customRepo) =>
    ipcRenderer.invoke(IPC.SYNC_GITHUB_LOGIN_TOKEN, token, customRepo),
  syncGithubLogout: () => ipcRenderer.invoke(IPC.SYNC_GITHUB_LOGOUT),
  syncListDevices: (forceRefresh) => ipcRenderer.invoke(IPC.SYNC_LIST_DEVICES, forceRefresh),
  syncSendTabs: (req) => ipcRenderer.invoke(IPC.SYNC_SEND_TABS, req),
  syncPullDeviceTabs: (req) => ipcRenderer.invoke(IPC.SYNC_PULL_DEVICE_TABS, req),
  syncCheckHandoffNow: () => ipcRenderer.invoke(IPC.SYNC_CHECK_HANDOFF_NOW),
  onSyncStatusUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: SyncStatusEvent): void => cb(ev)
    ipcRenderer.on(IPC.SYNC_STATUS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.SYNC_STATUS_UPDATED, handler)
  },

  getFxRates: () => ipcRenderer.invoke(IPC.FX_RATES_GET),

  getUpdateState: () => ipcRenderer.invoke(IPC.UPDATE_GET_STATE),
  checkForUpdates: () => ipcRenderer.invoke(IPC.UPDATE_CHECK),
  downloadUpdate: () => ipcRenderer.invoke(IPC.UPDATE_DOWNLOAD),
  cancelUpdateDownload: () => ipcRenderer.invoke(IPC.UPDATE_CANCEL_DOWNLOAD),
  installUpdate: () => ipcRenderer.invoke(IPC.UPDATE_INSTALL),
  onUpdateStateUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: AppUpdateState): void => cb(state)
    ipcRenderer.on(IPC.UPDATE_STATE_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.UPDATE_STATE_UPDATED, handler)
  },

  getSettings: () => ipcRenderer.invoke(IPC.SETTINGS_GET),
  saveSettings: (next) => ipcRenderer.invoke(IPC.SETTINGS_SAVE, next),
  onAppearance: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, next: Appearance): void => cb(next)
    ipcRenderer.on(IPC.APPEARANCE, handler)
    return () => ipcRenderer.removeListener(IPC.APPEARANCE, handler)
  },
  onSettingsUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, next: LucentSettings): void => cb(next)
    ipcRenderer.on(IPC.SETTINGS_UPDATED, handler)
    return () => ipcRenderer.removeListener(IPC.SETTINGS_UPDATED, handler)
  },
  testProvider: (provider, settings) =>
    ipcRenderer.invoke(IPC.SETTINGS_TEST_PROVIDER, provider, settings)
}

contextBridge.exposeInMainWorld('lucent', api)
