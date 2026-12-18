import type { WebContents } from 'electron'
import type {
  DevToolsBoxModel,
  DevToolsConsoleEntry,
  DevToolsCssRule,
  DevToolsDomNode,
  DevToolsEventPayload,
  DevToolsNetworkEntry,
  DevToolsNetworkTiming,
  DevToolsNodeDetails,
  DevToolsSecurityDetails,
  DevToolsStorageSnapshot,
  XRayCaptureItem
} from '@shared/types'

interface PendingXRayRequest {
  url: string
  method: string
  status: number
  contentType: string
}

interface RawCdpDomNode {
  nodeId?: number
  backendNodeId?: number
  nodeType?: number
  nodeName?: string
  localName?: string
  nodeValue?: string
  attributes?: string[]
  childNodeCount?: number
  children?: RawCdpDomNode[]
}

export interface AgentDialogEvent {
  type: 'alert' | 'confirm' | 'prompt' | 'beforeunload' | string
  message: string
  url: string
  defaultPrompt?: string
  handled: boolean
  action?: 'accept' | 'dismiss'
  timestamp: number
}

interface TabCdpState {
  tabId: string
  webContents: WebContents
  attached: boolean
  xRayEnabled: boolean
  devtoolsEnabled: boolean
  pickerActive: boolean
  dialogPolicy: 'accept' | 'dismiss' | 'manual'
  dialogPromptText: string
  dialogHistory: AgentDialogEvent[]
  lastNetworkActivityAt: number
  pendingXRay: Map<string, PendingXRayRequest>
  captures: XRayCaptureItem[]
  consoleEntries: DevToolsConsoleEntry[]
  networkMap: Map<string, DevToolsNetworkEntry>
  networkOrder: string[]
  wrIdToKey: Map<number, string>
  pairedCdpKeys: Set<string>
  extraReqHeaders: Map<string, Record<string, string>>
  extraResHeaders: Map<string, { headers: Record<string, string>; statusCode?: number }>
  // Live synchronized DOM mirror so nodeIds never go stale and deep ancestors auto-expand
  domRoot: DevToolsDomNode | null
  domNodeMap: Map<number, DevToolsDomNode>
  domParentMap: Map<number, number>
  childNodesWaiters: Map<number, (children: DevToolsDomNode[]) => void>
  messageListener?: (_event: Electron.Event, method: string, params: Record<string, unknown>) => void
  detachListener?: (_event: Electron.Event, reason: string) => void
}

const MAX_CAPTURES_PER_TAB = 25
const MAX_CONSOLE_ENTRIES = 150
const MAX_NETWORK_ENTRIES_ACTIVE = 200
const MAX_NETWORK_ENTRIES_PASSIVE = 50
const MAX_BODY_CHARS = 48_000
const SENSITIVE_QUERY_KEYS = [
  'token',
  'key',
  'apikey',
  'api_key',
  'auth',
  'secret',
  'password',
  'session',
  'sig'
]

const HIGHLIGHT_CONFIG = {
  showInfo: true,
  showStyles: true,
  showRulers: false,
  showExtensionLines: false,
  contentColor: { r: 56, g: 189, b: 248, a: 0.30 },
  paddingColor: { r: 52, g: 211, b: 153, a: 0.24 },
  borderColor: { r: 167, g: 139, b: 250, a: 0.34 },
  marginColor: { r: 251, g: 191, b: 36, a: 0.22 }
}

const IMPORTANT_COMPUTED_PROPS = new Set([
  'display',
  'position',
  'width',
  'height',
  'margin',
  'padding',
  'border-radius',
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'flex-direction',
  'justify-content',
  'align-items',
  'gap',
  'grid-template-columns',
  'z-index',
  'opacity',
  'overflow',
  'box-shadow',
  'backdrop-filter'
])

function sanitizeUrlForCapture(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    for (const k of [...u.searchParams.keys()]) {
      const lower = k.toLowerCase()
      if (SENSITIVE_QUERY_KEYS.some((s) => lower.includes(s))) {
        u.searchParams.set(k, '[REDACTED]')
      }
    }
    return u.toString()
  } catch {
    return rawUrl
  }
}

function isJsonContentType(mime: string): boolean {
  const lower = mime.toLowerCase()
  return lower.includes('application/json') || lower.includes('+json') || lower.includes('text/json')
}

function formatRemoteObject(obj: Record<string, unknown> | undefined): string {
  if (!obj) return 'undefined'
  const type = String(obj.type ?? '')
  const subtype = String(obj.subtype ?? '')

  if (type === 'undefined') return 'undefined'
  if (subtype === 'null') return 'null'
  if (type === 'string') return String(obj.value ?? '')
  if (type === 'number' || type === 'boolean' || type === 'bigint') {
    return String(obj.value ?? obj.unserializableValue ?? obj.description ?? '')
  }
  if (type === 'symbol' || type === 'function') {
    return String(obj.description ?? type)
  }

  const preview = obj.preview as
    | {
        subtype?: string
        description?: string
        overflow?: boolean
        properties?: Array<{ name?: string; value?: string; type?: string }>
      }
    | undefined

  if (preview?.properties && preview.properties.length > 0) {
    if (preview.subtype === 'array') {
      const items = preview.properties.map((p) => p.value ?? p.type ?? '').join(', ')
      return `[${items}${preview.overflow ? ', …' : ''}]`
    }
    const pairs = preview.properties.map((p) => `${p.name}: ${p.value ?? p.type ?? ''}`).join(', ')
    const prefix =
      preview.description && preview.description !== 'Object' ? `${preview.description} ` : ''
    return `${prefix}{ ${pairs}${preview.overflow ? ', …' : ''} }`
  }

  if (obj.value !== undefined) {
    try {
      return JSON.stringify(obj.value, null, 2)
    } catch {
      return String(obj.value)
    }
  }
  return String(obj.description ?? '[Object]')
}

function serializeDomNode(raw: RawCdpDomNode): DevToolsDomNode | null {
  const nodeType = raw.nodeType ?? 0
  if (nodeType === 3 && !(raw.nodeValue ?? '').trim()) {
    return null
  }
  if (nodeType !== 1 && nodeType !== 3 && nodeType !== 8 && nodeType !== 9) {
    return null
  }

  const attributes: Array<{ name: string; value: string }> = []
  if (Array.isArray(raw.attributes)) {
    for (let i = 0; i + 1 < raw.attributes.length; i += 2) {
      attributes.push({ name: raw.attributes[i], value: raw.attributes[i + 1] })
    }
  }

  const children = Array.isArray(raw.children)
    ? raw.children
        .map((child) => serializeDomNode(child))
        .filter((c): c is DevToolsDomNode => c !== null)
    : undefined

  return {
    nodeId: raw.nodeId ?? 0,
    backendNodeId: raw.backendNodeId,
    nodeType,
    nodeName: raw.nodeName ?? '',
    localName: raw.localName || (raw.nodeName ?? '').toLowerCase(),
    nodeValue: nodeType === 3 || nodeType === 8 ? (raw.nodeValue ?? '').trim() : undefined,
    attributes,
    childNodeCount: raw.childNodeCount ?? children?.length ?? 0,
    children
  }
}

function cloneDomNode(node: DevToolsDomNode): DevToolsDomNode {
  return {
    ...node,
    attributes: node.attributes.map((a) => ({ ...a })),
    children: node.children ? node.children.map((c) => cloneDomNode(c)) : undefined
  }
}

function parseQuadBox(
  quad: number[] | undefined
): { left: number; top: number; right: number; bottom: number } | null {
  if (!Array.isArray(quad) || quad.length < 8) return null
  const xs = [quad[0], quad[2], quad[4], quad[6]]
  const ys = [quad[1], quad[3], quad[5], quad[7]]
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys)
  }
}

function buildSelectorHint(node: DevToolsDomNode | null): string {
  if (!node) return ''
  const idAttr = node.attributes.find((a) => a.name === 'id')?.value
  const classAttr = node.attributes.find((a) => a.name === 'class')?.value
  let sel = node.localName || node.nodeName.toLowerCase()
  if (idAttr) sel += `#${idAttr}`
  if (classAttr) {
    const classes = classAttr
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .join('.')
    if (classes) sel += `.${classes}`
  }
  return sel
}

function normalizeHeaders(raw: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!raw) return out
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) {
      out[k] = v.map((item) => String(item ?? '')).join('\n')
    } else if (v !== undefined && v !== null) {
      out[k] = String(v)
    }
  }
  return out
}

function mergeHeaders(
  base: Record<string, string> | undefined,
  extra: Record<string, string> | undefined
): Record<string, string> {
  const merged: Record<string, string> = { ...(base ?? {}) }
  if (!extra) return merged
  // Case-insensitive overwrite so ExtraInfo wire headers replace stripped duplicates cleanly
  const lowerIndex = new Map<string, string>()
  for (const k of Object.keys(merged)) {
    lowerIndex.set(k.toLowerCase(), k)
  }
  for (const [k, v] of Object.entries(extra)) {
    const existingKey = lowerIndex.get(k.toLowerCase())
    if (existingKey && existingKey !== k) {
      delete merged[existingKey]
    }
    merged[k] = v
    lowerIndex.set(k.toLowerCase(), k)
  }
  return merged
}

function parseRawHeadersText(text: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!text) return out
  const lines = text.split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    const val = line.slice(colon + 1).trim()
    if (!key) continue
    out[key] = out[key] ? `${out[key]}\n${val}` : val
  }
  return out
}

function extractTiming(rawTiming: Record<string, unknown> | undefined): DevToolsNetworkTiming | undefined {
  if (!rawTiming) return undefined
  const num = (k: string): number => {
    const v = Number(rawTiming[k])
    return Number.isFinite(v) ? v : -1
  }
  const dnsStart = num('dnsStart')
  const dnsEnd = num('dnsEnd')
  const connectStart = num('connectStart')
  const connectEnd = num('connectEnd')
  const sslStart = num('sslStart')
  const sslEnd = num('sslEnd')
  const sendEnd = num('sendEnd')
  const receiveHeadersEnd = num('receiveHeadersEnd')

  const dnsMs = dnsStart >= 0 && dnsEnd >= dnsStart ? Math.round(dnsEnd - dnsStart) : 0
  const sslMs = sslStart >= 0 && sslEnd >= sslStart ? Math.round(sslEnd - sslStart) : 0
  const totalConnect =
    connectStart >= 0 && connectEnd >= connectStart ? Math.round(connectEnd - connectStart) : 0
  const connectMs = Math.max(0, totalConnect - sslMs)
  const waitMs =
    sendEnd >= 0 && receiveHeadersEnd >= sendEnd ? Math.round(receiveHeadersEnd - sendEnd) : 0

  return { dnsMs, connectMs, sslMs, waitMs, downloadMs: 0 }
}

function extractSecurityDetails(
  rawSec: Record<string, unknown> | undefined
): DevToolsSecurityDetails | undefined {
  if (!rawSec) return undefined
  const protocol = String(rawSec.protocol ?? '')
  if (!protocol) return undefined
  return {
    protocol,
    cipher: String(rawSec.cipher ?? ''),
    subjectName: String(rawSec.subjectName ?? ''),
    issuer: String(rawSec.issuer ?? ''),
    validTo: Number(rawSec.validTo ?? 0)
  }
}

function decodeUploadData(
  uploadData: Array<{ bytes?: Buffer; file?: string }> | undefined
): string | undefined {
  if (!Array.isArray(uploadData) || uploadData.length === 0) return undefined
  const parts: string[] = []
  for (const chunk of uploadData) {
    if (chunk.bytes) {
      parts.push(chunk.bytes.toString('utf8'))
    } else if (chunk.file) {
      parts.push(`[File: ${chunk.file}]`)
    }
  }
  const joined = parts.join('')
  return joined ? joined.slice(0, 16_000) : undefined
}

function mapWebRequestResourceType(rt: string): string {
  switch (rt) {
    case 'mainFrame':
    case 'subFrame':
      return 'Document'
    case 'xhr':
      return 'XHR'
    case 'script':
      return 'Script'
    case 'stylesheet':
      return 'Stylesheet'
    case 'image':
      return 'Image'
    case 'font':
      return 'Font'
    case 'media':
      return 'Media'
    case 'webSocket':
      return 'WebSocket'
    default:
      return rt ? rt[0].toUpperCase() + rt.slice(1) : 'Other'
  }
}

export class CdpManager {
  private states = new Map<string, TabCdpState>()
  private wcIdToTabId = new Map<number, string>()
  private agentEmulatedTabs = new Set<string>()
  private onTabXRayChange: (tabId: string, enabled: boolean, count: number) => void
  private onDevToolsEvent?: (ev: DevToolsEventPayload) => void

  constructor(
    onTabXRayChange: (tabId: string, enabled: boolean, count: number) => void,
    onDevToolsEvent?: (ev: DevToolsEventPayload) => void
  ) {
    this.onTabXRayChange = onTabXRayChange
    this.onDevToolsEvent = onDevToolsEvent
  }

  registerTab(tabId: string, webContents: WebContents): void {
    if (this.states.has(tabId)) return
    this.wcIdToTabId.set(webContents.id, tabId)
    this.states.set(tabId, {
      tabId,
      webContents,
      attached: false,
      xRayEnabled: false,
      devtoolsEnabled: false,
      pickerActive: false,
      dialogPolicy: 'dismiss',
      dialogPromptText: '',
      dialogHistory: [],
      lastNetworkActivityAt: 0,
      pendingXRay: new Map(),
      captures: [],
      consoleEntries: [],
      networkMap: new Map(),
      networkOrder: [],
      wrIdToKey: new Map(),
      pairedCdpKeys: new Set(),
      extraReqHeaders: new Map(),
      extraResHeaders: new Map(),
      domRoot: null,
      domNodeMap: new Map(),
      domParentMap: new Map(),
      childNodesWaiters: new Map()
    })
  }

  unregisterTab(tabId: string): void {
    this.agentEmulatedTabs.delete(tabId)
    const state = this.states.get(tabId)
    if (!state) return
    this.wcIdToTabId.delete(state.webContents.id)
    this.detach(state)
    this.states.delete(tabId)
  }

  detachForNativeDevTools(tabId: string): void {
    const state = this.states.get(tabId)
    if (!state) return
    this.detach(state)
    this.onTabXRayChange(tabId, false, state.captures.length)
  }

  // ==================== Passive session.webRequest Complete HTTP/HTTPS Capture ====================
  handleWebRequestBefore(details: {
    id: number
    webContentsId?: number
    url: string
    method: string
    resourceType: string
    timestamp: number
    uploadData?: Array<{ bytes?: Buffer; file?: string }>
  }): void {
    const tabId = details.webContentsId ? this.wcIdToTabId.get(details.webContentsId) : undefined
    if (!tabId) return
    const state = this.states.get(tabId)
    if (!state) return
    if (!/^https?:\/\//i.test(details.url)) return

    const postData = decodeUploadData(details.uploadData)?.slice(
      0,
      state.devtoolsEnabled ? 16_000 : 4000
    )
    const now = Date.now()

    // Pair with a very recent unpaired CDP entry for the exact same (url, method) to avoid duplicates
    for (let i = state.networkOrder.length - 1; i >= Math.max(0, state.networkOrder.length - 20); i--) {
      const key = state.networkOrder[i]
      if (state.pairedCdpKeys.has(key)) continue
      const entry = state.networkMap.get(key)
      if (
        entry &&
        entry.source === 'cdp' &&
        entry.url === details.url &&
        entry.method === (details.method || 'GET') &&
        now - entry.startTime < 2500
      ) {
        state.wrIdToKey.set(details.id, key)
        state.pairedCdpKeys.add(key)
        if (postData && !entry.postData) {
          entry.postData = postData
          entry.hasPostData = true
          if (state.devtoolsEnabled || state.xRayEnabled) {
            this.onDevToolsEvent?.({ tabId, type: 'network-updated', entry: { ...entry } })
          }
        }
        return
      }
    }

    // Never drop any HTTP/HTTPS request — create webRequest entry immediately (CDP will upgrade in-place if it arrives)
    const reqKey = `wr-${details.id}`
    state.wrIdToKey.set(details.id, reqKey)
    const entry: DevToolsNetworkEntry = {
      requestId: reqKey,
      url: details.url,
      method: details.method || 'GET',
      status: 0,
      statusText: '',
      resourceType: mapWebRequestResourceType(details.resourceType),
      mimeType: '',
      size: 0,
      durationMs: 0,
      startTime: Math.round(details.timestamp || now),
      finished: false,
      source: 'webRequest',
      postData,
      hasPostData: Boolean(postData)
    }
    this.upsertNetworkEntry(state, entry)
  }

  handleWebRequestSendHeaders(details: {
    id: number
    webContentsId?: number
    url: string
    method: string
    requestHeaders: Record<string, string>
  }): void {
    const tabId = details.webContentsId ? this.wcIdToTabId.get(details.webContentsId) : undefined
    if (!tabId) return
    const state = this.states.get(tabId)
    if (!state) return

    const headers = normalizeHeaders(details.requestHeaders)
    const key = state.wrIdToKey.get(details.id) ?? `wr-${details.id}`
    const entry = state.networkMap.get(key)
    if (entry) {
      entry.requestHeaders = mergeHeaders(entry.requestHeaders, headers)
      this.upsertNetworkEntry(state, entry)
    }
  }

  handleWebRequestResponseStarted(details: {
    id: number
    webContentsId?: number
    url: string
    statusCode: number
    statusLine: string
    responseHeaders?: Record<string, string[]>
    ip?: string
    fromCache: boolean
  }): void {
    const tabId = details.webContentsId ? this.wcIdToTabId.get(details.webContentsId) : undefined
    if (!tabId) return
    const state = this.states.get(tabId)
    if (!state) return

    const headers = normalizeHeaders(details.responseHeaders)
    const contentType =
      headers['content-type'] || headers['Content-Type'] || headers['CONTENT-TYPE'] || ''
    const contentLen = Number(headers['content-length'] || headers['Content-Length'] || 0)

    const key = state.wrIdToKey.get(details.id) ?? `wr-${details.id}`
    const entry = state.networkMap.get(key)
    if (!entry) return

    if (!entry.status && details.statusCode) entry.status = details.statusCode
    if (!entry.statusText && details.statusLine) {
      entry.statusText = details.statusLine.split(' ').slice(2).join(' ') || ''
    }
    if (!entry.protocol && details.statusLine) {
      entry.protocol = details.statusLine.split(' ')[0]?.toLowerCase()
    }
    entry.responseHeaders = mergeHeaders(entry.responseHeaders, headers)
    if (!entry.mimeType && contentType) entry.mimeType = contentType.split(';')[0].trim()
    if (!entry.size && contentLen > 0) entry.size = contentLen
    if (!entry.remoteAddress && details.ip) entry.remoteAddress = details.ip
    entry.fromCache = entry.fromCache || details.fromCache
    this.upsertNetworkEntry(state, entry)
  }

  handleWebRequestCompleted(details: {
    id: number
    webContentsId?: number
    statusCode: number
    timestamp: number
    fromCache: boolean
    ip?: string
    responseHeaders?: Record<string, string[]>
  }): void {
    const tabId = details.webContentsId ? this.wcIdToTabId.get(details.webContentsId) : undefined
    if (!tabId) return
    const state = this.states.get(tabId)
    if (!state) return

    const key = state.wrIdToKey.get(details.id) ?? `wr-${details.id}`
    const entry = state.networkMap.get(key)
    if (!entry) return
    if (!entry.status && details.statusCode) entry.status = details.statusCode
    if (details.responseHeaders) {
      entry.responseHeaders = mergeHeaders(
        entry.responseHeaders,
        normalizeHeaders(details.responseHeaders)
      )
    }
    entry.fromCache = entry.fromCache || details.fromCache
    if (!entry.remoteAddress && details.ip) entry.remoteAddress = details.ip
    if (entry.source === 'webRequest') {
      entry.finished = true
      entry.durationMs = Math.max(1, Math.round((details.timestamp || Date.now()) - entry.startTime))
    }
    this.upsertNetworkEntry(state, entry)
  }

  handleWebRequestError(details: {
    id: number
    webContentsId?: number
    error: string
    timestamp: number
  }): void {
    const tabId = details.webContentsId ? this.wcIdToTabId.get(details.webContentsId) : undefined
    if (!tabId) return
    const state = this.states.get(tabId)
    if (!state) return

    const key = state.wrIdToKey.get(details.id) ?? `wr-${details.id}`
    const entry = state.networkMap.get(key)
    if (!entry) return
    if (entry.source === 'webRequest') {
      entry.finished = true
      entry.failed = true
      entry.errorText = details.error
      entry.durationMs = Math.max(1, Math.round((details.timestamp || Date.now()) - entry.startTime))
      this.upsertNetworkEntry(state, entry)
    }
  }

  // ==================== X-Ray API ====================
  async toggleXRay(tabId: string, forceEnabled?: boolean): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return false

    const target = forceEnabled !== undefined ? forceEnabled : !state.xRayEnabled
    if (target === state.xRayEnabled) return state.xRayEnabled

    if (target) {
      const ok = await this.enableXRay(state)
      this.onTabXRayChange(tabId, ok, state.captures.length)
      return ok
    } else {
      await this.disableXRay(state)
      this.onTabXRayChange(tabId, false, state.captures.length)
      return false
    }
  }

  getCaptures(tabId: string): XRayCaptureItem[] {
    return [...(this.states.get(tabId)?.captures ?? [])]
  }

  clearCaptures(tabId: string): void {
    const state = this.states.get(tabId)
    if (!state) return
    state.captures = []
    state.pendingXRay.clear()
    this.onTabXRayChange(tabId, state.xRayEnabled, 0)
  }

  formatXRayDigest(tabId: string, maxChars = 16_000): string {
    const items = this.getCaptures(tabId)
    if (items.length === 0) return ''

    const parts: string[] = []
    let used = 0
    for (const item of [...items].reverse()) {
      const block = `[X-Ray JSON] ${item.method} ${item.url} (HTTP ${item.status}, ${item.size}B)\n${item.bodyText.slice(0, 4000)}`
      if (used + block.length > maxChars && parts.length > 0) break
      parts.push(block)
      used += block.length
    }
    return parts.join('\n\n---\n\n')
  }

  /**
   * Fast non-blocking attach of Network domain only (safe on a brand-new WebContentsView
   * before loadURL so the initial HTML document also captures TLS cert, Timing & Response Body).
   */
  async enableNetworkEarly(tabId: string): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return false
    const ok = await this.ensureAttached(state)
    if (!ok) return false
    this.ensureMessageListener(state)
    state.devtoolsEnabled = true
    try {
      await Promise.race([
        state.webContents.debugger.sendCommand('Network.enable', {
          maxResourceBufferSize: 1024 * 1024 * 4,
          maxTotalBufferSize: 1024 * 1024 * 20,
          maxPostDataSize: 65536
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 350))
      ])
      return true
    } catch {
      return false
    }
  }

  /**
   * Release CDP debugger & heavy DOM/Network buffers as soon as DevTools closes
   * (immediately frees 20-60MB of Chromium internal DevTools buffers per tab!).
   */
  async disableDevTools(tabId: string): Promise<void> {
    const state = this.states.get(tabId)
    if (!state) return
    state.devtoolsEnabled = false
    state.pickerActive = false
    state.domRoot = null
    state.domNodeMap.clear()
    state.domParentMap.clear()
    state.extraReqHeaders.clear()
    state.extraResHeaders.clear()
    state.childNodesWaiters.clear()

    // Trim network buffer down to lightweight passive limit
    this.trimTabNetworkBuffer(state, MAX_NETWORK_ENTRIES_PASSIVE)

    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return

    if (!state.xRayEnabled) {
      // No X-Ray active -> detach debugger completely to free all Chromium inspector overhead!
      this.detach(state)
      return
    }

    // X-Ray still active -> disable DOM/CSS/Overlay/Runtime/Log while keeping Network
    const disableSafe = async (method: string): Promise<void> => {
      try {
        await state.webContents.debugger.sendCommand(method)
      } catch {
        // Ignore
      }
    }
    await Promise.all([
      disableSafe('Overlay.disable'),
      disableSafe('CSS.disable'),
      disableSafe('DOM.disable'),
      disableSafe('Runtime.disable'),
      disableSafe('Log.disable')
    ])
  }

  /**
   * Shrinks in-memory CDP/webRequest buffers across all non-active tabs during Memory Boost.
   */
  trimMemory(activeTabId: string | null): void {
    for (const [id, state] of this.states.entries()) {
      if (id === activeTabId && state.devtoolsEnabled) continue
      this.trimTabNetworkBuffer(state, 25)
      if (state.consoleEntries.length > 30) {
        state.consoleEntries = state.consoleEntries.slice(-30)
      }
      state.extraReqHeaders.clear()
      state.extraResHeaders.clear()
      if (!state.devtoolsEnabled) {
        state.domRoot = null
        state.domNodeMap.clear()
        state.domParentMap.clear()
      }
    }
  }

  private trimTabNetworkBuffer(state: TabCdpState, maxEntries: number): void {
    while (state.networkOrder.length > maxEntries) {
      const oldest = state.networkOrder.shift()
      if (oldest) {
        state.networkMap.delete(oldest)
        state.pairedCdpKeys.delete(oldest)
      }
    }
    if (state.wrIdToKey.size > maxEntries * 2) {
      const activeKeys = new Set(state.networkOrder)
      for (const [wrId, key] of state.wrIdToKey.entries()) {
        if (!activeKeys.has(key)) state.wrIdToKey.delete(wrId)
      }
    }
  }

  // ==================== Built-in Liquid Glass DevTools API ====================
  async enableDevTools(tabId: string): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return false

    const ok = await this.ensureAttached(state)
    if (!ok) return false
    this.ensureMessageListener(state)
    state.devtoolsEnabled = true

    const sendSafe = async (method: string, params?: Record<string, unknown>): Promise<void> => {
      if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
      try {
        await Promise.race([
          state.webContents.debugger.sendCommand(method, params),
          new Promise<void>((resolve) => setTimeout(resolve, 1800))
        ])
      } catch {
        // Ignore domain-specific errors on transient pages
      }
    }

    // Enable Network first so early HTTP/HTTPS requests capture bodies & TLS details immediately
    await sendSafe('Network.enable', {
      maxResourceBufferSize: 1024 * 1024 * 4,
      maxTotalBufferSize: 1024 * 1024 * 20,
      maxPostDataSize: 65536
    })

    await Promise.all([
      sendSafe('Runtime.enable'),
      sendSafe('Log.enable'),
      sendSafe('DOM.enable'),
      sendSafe('CSS.enable'),
      sendSafe('Overlay.enable')
    ])

    return true
  }

  /**
   * Lightweight MCP/Agent observability attach: enables Network + Runtime + Log without
   * heavy DOM/CSS/Overlay inspector overhead.
   */
  async enableAgentObservability(tabId: string, enableXRay = false): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return false
    const ok = await this.ensureAttached(state)
    if (!ok) return false
    this.ensureMessageListener(state)
    state.devtoolsEnabled = true
    if (enableXRay) {
      state.xRayEnabled = true
    }
    const sendSafe = async (method: string, params?: Record<string, unknown>): Promise<void> => {
      if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
      try {
        await Promise.race([
          state.webContents.debugger.sendCommand(method, params),
          new Promise<void>((resolve) => setTimeout(resolve, 1200))
        ])
      } catch {
        // Ignore transient errors
      }
    }
    await Promise.all([
      sendSafe('Network.enable', {
        maxResourceBufferSize: 1024 * 1024 * 4,
        maxTotalBufferSize: 1024 * 1024 * 20,
        maxPostDataSize: 65536
      }),
      sendSafe('Runtime.enable'),
      sendSafe('Log.enable'),
      sendSafe('Page.enable')
    ])
    return true
  }

  async configureDialogPolicy(
    tabId: string,
    policy: 'accept' | 'dismiss' | 'manual',
    promptText = ''
  ): Promise<{ ok: boolean; policy: 'accept' | 'dismiss' | 'manual'; history: AgentDialogEvent[] }> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) {
      return { ok: false, policy, history: [] }
    }
    state.dialogPolicy = policy
    state.dialogPromptText = promptText
    const ok = await this.ensureAttached(state)
    if (ok) {
      this.ensureMessageListener(state)
      try {
        await state.webContents.debugger.sendCommand('Page.enable')
      } catch {
        // Ignore
      }
    }
    return { ok, policy: state.dialogPolicy, history: [...state.dialogHistory] }
  }

  getDialogEvents(tabId: string, clear = false): AgentDialogEvent[] {
    const state = this.states.get(tabId)
    if (!state) return []
    const out = [...state.dialogHistory]
    if (clear) state.dialogHistory = []
    return out
  }

  async setFileInputFiles(
    tabId: string,
    resolveElementExpr: string,
    files: string[]
  ): Promise<{ ok: boolean; error?: string; count?: number }> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) {
      return { ok: false, error: '目标标签页不可用' }
    }
    const ok = await this.ensureAttached(state)
    if (!ok) return { ok: false, error: '无法挂载 CDP 调试器' }
    this.ensureMessageListener(state)
    try {
      await state.webContents.debugger.sendCommand('DOM.enable')
      await state.webContents.debugger.sendCommand('DOM.getDocument', { depth: 0 })
      const evalRes = (await state.webContents.debugger.sendCommand('Runtime.evaluate', {
        expression: resolveElementExpr,
        returnByValue: false
      })) as { result?: { objectId?: string; subtype?: string; type?: string } }
      const objectId = evalRes?.result?.objectId
      if (!objectId || evalRes?.result?.subtype === 'null') {
        return { ok: false, error: '未找到目标文件上传框 (<input type="file">)' }
      }
      try {
        const nodeRes = (await state.webContents.debugger.sendCommand('DOM.requestNode', {
          objectId
        })) as { nodeId?: number }
        if (!nodeRes?.nodeId) {
          return { ok: false, error: '无法解析目标元素的 DOM NodeId' }
        }
        await state.webContents.debugger.sendCommand('DOM.setFileInputFiles', {
          nodeId: nodeRes.nodeId,
          files
        })
        return { ok: true, count: files.length }
      } finally {
        void state.webContents.debugger
          .sendCommand('Runtime.releaseObject', { objectId })
          .catch(() => {})
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  getNetworkActivityStats(tabId: string): {
    inFlightCount: number
    lastActivityAt: number
    entries: DevToolsNetworkEntry[]
  } {
    const state = this.states.get(tabId)
    if (!state) return { inFlightCount: 0, lastActivityAt: 0, entries: [] }
    const entries = state.networkOrder
      .map((id) => state.networkMap.get(id))
      .filter((e): e is DevToolsNetworkEntry => Boolean(e))
    let inFlightCount = 0
    for (const e of entries) {
      if (!e.finished && !e.failed) inFlightCount++
    }
    return {
      inFlightCount,
      lastActivityAt: state.lastNetworkActivityAt,
      entries
    }
  }

  async setColorSchemeEmulation(
    tabId: string,
    colorScheme: 'dark' | 'light' | 'auto'
  ): Promise<boolean> {
    const res = await this.sendAgentCdpCommand(tabId, 'Emulation.setEmulatedMedia', {
      features:
        colorScheme === 'auto'
          ? []
          : [{ name: 'prefers-color-scheme', value: colorScheme }]
    })
    return res !== null
  }

  async sendAgentCdpCommand<T = Record<string, unknown>>(
    tabId: string,
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = 5000
  ): Promise<T | null> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return null
    const ok = await this.ensureAttached(state)
    if (!ok) return null
    this.ensureMessageListener(state)
    if (method === 'Emulation.setDeviceMetricsOverride') {
      this.agentEmulatedTabs.add(tabId)
    } else if (method === 'Emulation.clearDeviceMetricsOverride') {
      this.agentEmulatedTabs.delete(tabId)
    }
    try {
      const res = await Promise.race([
        state.webContents.debugger.sendCommand(method, params),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
      ])
      if (res === null) return null
      return (res ?? {}) as T
    } catch {
      return null
    }
  }

  clearAgentEmulation(tabId: string): void {
    if (!this.agentEmulatedTabs.has(tabId)) return
    this.agentEmulatedTabs.delete(tabId)
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
    void state.webContents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {})
  }

  getDevToolsSnapshot(tabId: string): {
    console: DevToolsConsoleEntry[]
    network: DevToolsNetworkEntry[]
    pickerActive: boolean
  } {
    const state = this.states.get(tabId)
    if (!state) return { console: [], network: [], pickerActive: false }
    const network = state.networkOrder
      .map((id) => state.networkMap.get(id))
      .filter((e): e is DevToolsNetworkEntry => Boolean(e))
    return {
      console: [...state.consoleEntries],
      network,
      pickerActive: state.pickerActive
    }
  }

  clearConsole(tabId: string): void {
    const state = this.states.get(tabId)
    if (!state) return
    state.consoleEntries = []
    this.onDevToolsEvent?.({ tabId, type: 'console-cleared' })
  }

  clearNetwork(tabId: string): void {
    const state = this.states.get(tabId)
    if (!state) return
    state.networkMap.clear()
    state.networkOrder = []
    state.wrIdToKey.clear()
    state.pairedCdpKeys.clear()
    state.extraReqHeaders.clear()
    state.extraResHeaders.clear()
    this.onDevToolsEvent?.({ tabId, type: 'network-cleared' })
  }

  async evaluateConsole(tabId: string, expression: string): Promise<DevToolsConsoleEntry | null> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return null
    const ok = await this.enableDevTools(tabId)
    if (!ok) return null

    const inputEntry: DevToolsConsoleEntry = {
      id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      level: 'input',
      text: expression,
      timestamp: Date.now()
    }
    this.pushConsoleEntry(state, inputEntry)

    try {
      const res = (await state.webContents.debugger.sendCommand('Runtime.evaluate', {
        expression,
        objectGroup: 'lucent-devtools-console',
        includeCommandLineAPI: true,
        generatePreview: true,
        awaitPromise: true,
        userGesture: true
      })) as {
        result?: Record<string, unknown>
        exceptionDetails?: { text?: string; exception?: Record<string, unknown> }
      }

      if (res.exceptionDetails) {
        const msg =
          formatRemoteObject(res.exceptionDetails.exception) ||
          res.exceptionDetails.text ||
          'Uncaught Error'
        const errEntry: DevToolsConsoleEntry = {
          id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          level: 'error',
          text: msg,
          timestamp: Date.now()
        }
        this.pushConsoleEntry(state, errEntry)
        return errEntry
      }

      const outEntry: DevToolsConsoleEntry = {
        id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level: 'result',
        text: formatRemoteObject(res.result),
        timestamp: Date.now()
      }
      this.pushConsoleEntry(state, outEntry)
      return outEntry
    } catch (err) {
      const errEntry: DevToolsConsoleEntry = {
        id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level: 'error',
        text: err instanceof Error ? err.message : String(err),
        timestamp: Date.now()
      }
      this.pushConsoleEntry(state, errEntry)
      return errEntry
    }
  }

  async getNetworkResponseBody(
    tabId: string,
    requestId: string
  ): Promise<{ body: string; base64Encoded: boolean; formatted: boolean }> {
    const state = this.states.get(tabId)
    if (!state) return { body: '', base64Encoded: false, formatted: false }

    const entry = state.networkMap.get(requestId)
    if (entry?.source === 'webRequest') {
      return {
        body: '// 此请求发生于打开开发者工具之前（已完整保留请求/响应头与载荷）。\n// 如需查看该接口的完整响应体，按 Ctrl+R 刷新页面即可由 CDP 实时捕获。',
        base64Encoded: false,
        formatted: false
      }
    }

    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return { body: '', base64Encoded: false, formatted: false }
    }
    try {
      const res = (await state.webContents.debugger.sendCommand('Network.getResponseBody', {
        requestId
      })) as { body?: string; base64Encoded?: boolean }
      const raw = res.body ?? ''
      if (res.base64Encoded) {
        return { body: raw, base64Encoded: true, formatted: false }
      }
      const trimmed = raw.trim()
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const pretty = JSON.stringify(JSON.parse(trimmed), null, 2)
          return {
            body: pretty.slice(0, MAX_BODY_CHARS),
            base64Encoded: false,
            formatted: true
          }
        } catch {
          // Not valid JSON
        }
      }
      return {
        body: raw.slice(0, MAX_BODY_CHARS),
        base64Encoded: false,
        formatted: false
      }
    } catch {
      return { body: '', base64Encoded: false, formatted: false }
    }
  }

  // ==================== Synchronized DOM Tree, Picker & Inspect-at-Point ====================
  private indexDomSubtree(state: TabCdpState, node: DevToolsDomNode, parentId?: number): void {
    if (node.nodeId > 0) {
      state.domNodeMap.set(node.nodeId, node)
      if (parentId !== undefined && parentId > 0) {
        state.domParentMap.set(node.nodeId, parentId)
      }
    }
    if (node.children) {
      for (const child of node.children) {
        this.indexDomSubtree(state, child, node.nodeId)
      }
    }
  }

  private collectAncestorPath(state: TabCdpState, nodeId: number): number[] {
    const path: number[] = []
    const seen = new Set<number>()
    let cur: number | undefined = nodeId
    while (cur && cur > 0 && !seen.has(cur)) {
      seen.add(cur)
      path.unshift(cur)
      cur = state.domParentMap.get(cur)
    }
    return path
  }

  private async ensureDomDocument(
    state: TabCdpState,
    forceRefresh = false
  ): Promise<DevToolsDomNode | null> {
    if (state.domRoot && !forceRefresh) {
      return state.domRoot
    }
    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return null
    try {
      const res = (await state.webContents.debugger.sendCommand('DOM.getDocument', {
        depth: 2,
        pierce: false
      })) as { root?: RawCdpDomNode }
      if (!res.root) return null
      const serialized = serializeDomNode(res.root)
      if (!serialized) return null

      state.domNodeMap.clear()
      state.domParentMap.clear()
      state.domRoot = serialized
      this.indexDomSubtree(state, serialized)
      return serialized
    } catch {
      return null
    }
  }

  async getDomRoot(tabId: string, forceRefresh = false): Promise<DevToolsDomNode | null> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return null
    const ok = await this.enableDevTools(tabId)
    if (!ok) return null
    const root = await this.ensureDomDocument(state, forceRefresh)
    return root ? cloneDomNode(root) : null
  }

  async expandDomNode(tabId: string, nodeId: number): Promise<DevToolsDomNode[]> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return []
    }

    const cached = state.domNodeMap.get(nodeId)
    if (cached?.children && cached.children.length > 0) {
      return cached.children.map((c) => cloneDomNode(c))
    }

    try {
      const waitChildren = new Promise<DevToolsDomNode[]>((resolve) => {
        const timer = setTimeout(() => {
          state.childNodesWaiters.delete(nodeId)
          const latest = state.domNodeMap.get(nodeId)
          resolve(latest?.children ? latest.children.map((c) => cloneDomNode(c)) : [])
        }, 1200)
        state.childNodesWaiters.set(nodeId, (nodes) => {
          clearTimeout(timer)
          resolve(nodes.map((c) => cloneDomNode(c)))
        })
      })

      await state.webContents.debugger.sendCommand('DOM.requestChildNodes', {
        nodeId,
        depth: 1
      })
      return await waitChildren
    } catch {
      state.childNodesWaiters.delete(nodeId)
      return []
    }
  }

  private async resolveNodePathAndEmit(
    state: TabCdpState,
    opts: { objectId?: string; backendNodeId?: number; nodeId?: number }
  ): Promise<{ nodeId: number; pathNodeIds: number[]; root: DevToolsDomNode | null } | null> {
    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return null
    const dbg = state.webContents.debugger
    await this.ensureDomDocument(state, false)

    let targetNodeId = opts.nodeId ?? 0
    try {
      let objectId = opts.objectId
      if (!targetNodeId && !objectId && opts.backendNodeId && opts.backendNodeId > 0) {
        const resolved = (await dbg.sendCommand('DOM.resolveNode', {
          backendNodeId: opts.backendNodeId
        })) as { object?: { objectId?: string } }
        objectId = resolved.object?.objectId
      }

      if (!targetNodeId && objectId) {
        const reqRes = (await dbg.sendCommand('DOM.requestNode', { objectId })) as {
          nodeId?: number
        }
        targetNodeId = reqRes.nodeId ?? 0
        void dbg.sendCommand('Runtime.releaseObject', { objectId }).catch(() => {})
      }

      if (!targetNodeId && opts.backendNodeId && opts.backendNodeId > 0) {
        const pushed = (await dbg.sendCommand('DOM.pushNodesByBackendIdsToFrontend', {
          backendNodeIds: [opts.backendNodeId]
        })) as { nodeIds?: number[] }
        targetNodeId = pushed.nodeIds?.[0] ?? 0
      }

      if (!targetNodeId || targetNodeId <= 0) return null

      // Allow any in-flight DOM.setChildNodes events to populate state.domNodeMap / domParentMap
      await new Promise((r) => setTimeout(r, 35))

      // If node still not indexed in domNodeMap (rare), describe & request parent path
      if (!state.domNodeMap.has(targetNodeId)) {
        const desc = (await dbg.sendCommand('DOM.describeNode', {
          nodeId: targetNodeId,
          depth: 0
        })) as { node?: RawCdpDomNode }
        if (desc.node) {
          const ser = serializeDomNode({ ...desc.node, nodeId: targetNodeId })
          if (ser) state.domNodeMap.set(targetNodeId, ser)
        }
      }

      const pathNodeIds = this.collectAncestorPath(state, targetNodeId)
      const root = state.domRoot ? cloneDomNode(state.domRoot) : null
      return { nodeId: targetNodeId, pathNodeIds, root }
    } catch {
      return null
    }
  }

  async searchDom(
    tabId: string,
    query: string
  ): Promise<{ nodeId: number; pathNodeIds: number[]; root: DevToolsDomNode | null; total: number } | null> {
    const q = query.trim()
    const state = this.states.get(tabId)
    if (!q || !state || state.webContents.isDestroyed()) return null
    const ok = await this.enableDevTools(tabId)
    if (!ok) return null
    await this.ensureDomDocument(state, false)

    const dbg = state.webContents.debugger
    try {
      const search = (await dbg.sendCommand('DOM.performSearch', {
        query: q,
        includeUserAgentShadowDOM: false
      })) as { searchId?: string; resultCount?: number }

      const total = search.resultCount ?? 0
      if (!search.searchId || total === 0) {
        if (search.searchId) {
          void dbg.sendCommand('DOM.discardSearchResults', { searchId: search.searchId }).catch(() => {})
        }
        return null
      }

      const res = (await dbg.sendCommand('DOM.getSearchResults', {
        searchId: search.searchId,
        fromIndex: 0,
        toIndex: 1
      })) as { nodeIds?: number[] }
      void dbg.sendCommand('DOM.discardSearchResults', { searchId: search.searchId }).catch(() => {})

      const firstId = res.nodeIds?.[0]
      if (!firstId) return null

      // Wait briefly for DOM.setChildNodes pushed by getSearchResults
      await new Promise((r) => setTimeout(r, 35))
      const resolved = await this.resolveNodePathAndEmit(state, { nodeId: firstId })
      if (!resolved) return null

      await this.highlightDomNode(tabId, resolved.nodeId)
      setTimeout(() => void this.highlightDomNode(tabId, null), 1200)
      return { ...resolved, total }
    } catch {
      return null
    }
  }

  async highlightDomNode(tabId: string, nodeId: number | null): Promise<void> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
    try {
      if (nodeId === null || nodeId <= 0) {
        await state.webContents.debugger.sendCommand('Overlay.hideHighlight')
      } else {
        await state.webContents.debugger.sendCommand('Overlay.highlightNode', {
          nodeId,
          highlightConfig: HIGHLIGHT_CONFIG
        })
      }
    } catch {
      // Ignore stale node highlights
    }
  }

  async toggleElementPicker(tabId: string, active: boolean): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return false
    const ok = await this.enableDevTools(tabId)
    if (!ok) return false

    try {
      // Ensure live DOM root exists BEFORE starting inspect mode so nodeIds stay valid
      await this.ensureDomDocument(state, false)
      await state.webContents.debugger.sendCommand('Overlay.setInspectMode', {
        mode: active ? 'searchForNode' : 'none',
        highlightConfig: HIGHLIGHT_CONFIG
      })
      state.pickerActive = active
      if (active) {
        // Move keyboard/mouse focus to the live page so hover tracking starts immediately
        state.webContents.focus()
      }
      this.onDevToolsEvent?.({ tabId, type: 'picker-state', active })
      return active
    } catch {
      state.pickerActive = false
      return false
    }
  }

  async inspectAtPoint(tabId: string, x: number, y: number): Promise<number | null> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return null
    const ok = await this.enableDevTools(tabId)
    if (!ok) return null

    try {
      await this.ensureDomDocument(state, false)
      const zoom = state.webContents.getZoomFactor() || 1
      const cssX = Math.max(0, Math.round(x / zoom))
      const cssY = Math.max(0, Math.round(y / zoom))

      // Resolve exact element at viewport coordinates (immune to scroll offset & DPI scaling!)
      const evalRes = (await state.webContents.debugger.sendCommand('Runtime.evaluate', {
        expression: `(() => {
          let el = document.elementFromPoint(${cssX}, ${cssY});
          while (el && el.shadowRoot) {
            const inner = el.shadowRoot.elementFromPoint(${cssX}, ${cssY});
            if (!inner || inner === el) break;
            el = inner;
          }
          return el || document.body || document.documentElement;
        })()`,
        returnByValue: false
      })) as { result?: { objectId?: string } }

      const objectId = evalRes.result?.objectId
      let resolved = objectId
        ? await this.resolveNodePathAndEmit(state, { objectId })
        : null

      // Fallback to CDP DOM.getNodeForLocation if elementFromPoint returned nothing
      if (!resolved) {
        const loc = (await state.webContents.debugger.sendCommand('DOM.getNodeForLocation', {
          x: cssX,
          y: cssY,
          includeUserAgentShadowDOM: false
        })) as { backendNodeId?: number; nodeId?: number }
        resolved = await this.resolveNodePathAndEmit(state, {
          nodeId: loc.nodeId,
          backendNodeId: loc.backendNodeId
        })
      }

      if (resolved && resolved.nodeId > 0) {
        await this.highlightDomNode(tabId, resolved.nodeId)
        setTimeout(() => void this.highlightDomNode(tabId, null), 1500)
        this.onDevToolsEvent?.({
          tabId,
          type: 'dom-inspected',
          nodeId: resolved.nodeId,
          pathNodeIds: resolved.pathNodeIds,
          root: resolved.root
        })
        return resolved.nodeId
      }
      return null
    } catch {
      return null
    }
  }

  async getNodeDetails(tabId: string, nodeId: number): Promise<DevToolsNodeDetails | null> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return null
    }

    try {
      const dbg = state.webContents.debugger
      const [descRes, matchedRes, computedRes, boxRes, htmlRes] = await Promise.allSettled([
        dbg.sendCommand('DOM.describeNode', { nodeId, depth: 0 }),
        dbg.sendCommand('CSS.getMatchedStylesForNode', { nodeId }),
        dbg.sendCommand('CSS.getComputedStyleForNode', { nodeId }),
        dbg.sendCommand('DOM.getBoxModel', { nodeId }),
        dbg.sendCommand('DOM.getOuterHTML', { nodeId })
      ])

      const descNode =
        descRes.status === 'fulfilled'
          ? serializeDomNode((descRes.value as { node?: RawCdpDomNode }).node ?? {})
          : state.domNodeMap.get(nodeId) ?? null

      const attributes = descNode?.attributes ?? []
      const inlineStyle = attributes.find((a) => a.name === 'style')?.value ?? ''

      const matchedRules: DevToolsCssRule[] = []
      if (matchedRes.status === 'fulfilled') {
        const val = matchedRes.value as {
          inlineStyle?: { cssProperties?: Array<{ name: string; value: string; disabled?: boolean }> }
          matchedCSSRules?: Array<{
            rule?: {
              origin?: string
              selectorList?: { text?: string }
              style?: { cssProperties?: Array<{ name: string; value: string; disabled?: boolean }> }
            }
          }>
        }

        if (val.inlineStyle?.cssProperties && val.inlineStyle.cssProperties.length > 0) {
          matchedRules.push({
            selector: 'element.style',
            origin: 'inline',
            properties: val.inlineStyle.cssProperties
              .filter((p) => p.name && p.value)
              .map((p) => ({ name: p.name, value: p.value, disabled: p.disabled }))
          })
        }

        const rules = val.matchedCSSRules ?? []
        for (const item of [...rules].reverse()) {
          const rule = item.rule
          if (!rule) continue
          const origin =
            rule.origin === 'user-agent' ? 'user-agent' : ('regular' as DevToolsCssRule['origin'])
          const props = (rule.style?.cssProperties ?? [])
            .filter((p) => p.name && p.value && !p.name.startsWith('-webkit-'))
            .slice(0, 28)
            .map((p) => ({ name: p.name, value: p.value, disabled: p.disabled }))
          if (props.length === 0) continue
          matchedRules.push({
            selector: rule.selectorList?.text || '*',
            origin,
            properties: props
          })
          if (matchedRules.length >= 18) break
        }
      }

      const computedStyles: Array<{ name: string; value: string }> = []
      if (computedRes.status === 'fulfilled') {
        const list =
          (computedRes.value as { computedStyle?: Array<{ name: string; value: string }> })
            .computedStyle ?? []
        for (const item of list) {
          if (IMPORTANT_COMPUTED_PROPS.has(item.name) && item.value) {
            computedStyles.push({ name: item.name, value: item.value })
          }
        }
      }

      let boxModel: DevToolsBoxModel | null = null
      if (boxRes.status === 'fulfilled') {
        const model = (
          boxRes.value as {
            model?: {
              width?: number
              height?: number
              content?: number[]
              padding?: number[]
              border?: number[]
              margin?: number[]
            }
          }
        ).model
        if (model) {
          const c = parseQuadBox(model.content)
          const p = parseQuadBox(model.padding)
          const b = parseQuadBox(model.border)
          const m = parseQuadBox(model.margin)
          if (c && p && b && m) {
            const round = (n: number): number => Math.max(0, Math.round(n))
            boxModel = {
              width: Math.round(model.width ?? c.right - c.left),
              height: Math.round(model.height ?? c.bottom - c.top),
              padding: [
                round(c.top - p.top),
                round(p.right - c.right),
                round(p.bottom - c.bottom),
                round(c.left - p.left)
              ],
              border: [
                round(p.top - b.top),
                round(b.right - p.right),
                round(b.bottom - p.bottom),
                round(p.left - b.left)
              ],
              margin: [
                round(b.top - m.top),
                round(m.right - b.right),
                round(m.bottom - b.bottom),
                round(b.left - m.left)
              ]
            }
          }
        }
      }

      const outerHTML =
        htmlRes.status === 'fulfilled'
          ? String((htmlRes.value as { outerHTML?: string }).outerHTML ?? '').slice(0, 6000)
          : ''

      return {
        nodeId,
        tagName: descNode?.localName || descNode?.nodeName.toLowerCase() || 'node',
        selector: buildSelectorHint(descNode),
        inlineStyle,
        attributes,
        matchedRules,
        computedStyles,
        boxModel,
        outerHTML
      }
    } catch {
      return null
    }
  }

  async setNodeInlineStyle(tabId: string, nodeId: number, styleText: string): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return false
    }
    try {
      await state.webContents.debugger.sendCommand('DOM.setAttributeValue', {
        nodeId,
        name: 'style',
        value: styleText
      })
      return true
    } catch {
      return false
    }
  }

  async deleteDomNode(tabId: string, nodeId: number): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return false
    }
    try {
      await state.webContents.debugger.sendCommand('DOM.removeNode', { nodeId })
      await this.highlightDomNode(tabId, null)
      state.domRoot = null
      this.onDevToolsEvent?.({ tabId, type: 'dom-invalidated' })
      return true
    } catch {
      return false
    }
  }

  async getStorageSnapshot(tabId: string): Promise<DevToolsStorageSnapshot> {
    const empty: DevToolsStorageSnapshot = {
      origin: '',
      cookies: [],
      localStorage: [],
      sessionStorage: []
    }
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed()) return empty
    const ok = await this.enableDevTools(tabId)
    if (!ok) return empty

    const dbg = state.webContents.debugger
    const url = state.webContents.getURL()

    try {
      const [cookieRes, webStorageRes] = await Promise.allSettled([
        dbg.sendCommand('Network.getCookies', url ? { urls: [url] } : {}),
        dbg.sendCommand('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const read = (s) => {
              const out = [];
              try {
                for (let i = 0; i < s.length; i++) {
                  const k = s.key(i);
                  if (k !== null) out.push({ key: k, value: String(s.getItem(k) ?? '') });
                }
              } catch {}
              return out;
            };
            return { origin: location.origin, localStorage: read(localStorage), sessionStorage: read(sessionStorage) };
          })()`
        })
      ])

      const cookies =
        cookieRes.status === 'fulfilled'
          ? (
              (cookieRes.value as {
                cookies?: Array<{
                  name: string
                  value: string
                  domain: string
                  path: string
                  httpOnly: boolean
                  secure: boolean
                  expires: number
                }>
              }).cookies ?? []
            ).map((c) => ({
              name: c.name,
              value: c.value,
              domain: c.domain,
              path: c.path,
              httpOnly: Boolean(c.httpOnly),
              secure: Boolean(c.secure),
              expires: Number(c.expires ?? -1)
            }))
          : []

      const storageVal =
        webStorageRes.status === 'fulfilled'
          ? ((webStorageRes.value as { result?: { value?: Partial<DevToolsStorageSnapshot> } })
              .result?.value ?? {})
          : {}

      return {
        origin: storageVal.origin || url,
        cookies,
        localStorage: storageVal.localStorage ?? [],
        sessionStorage: storageVal.sessionStorage ?? []
      }
    } catch {
      return empty
    }
  }

  async deleteStorageItem(
    tabId: string,
    kind: 'cookie' | 'localStorage' | 'sessionStorage',
    key: string,
    domain?: string,
    path?: string
  ): Promise<boolean> {
    const state = this.states.get(tabId)
    if (!state || state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) {
      return false
    }
    const dbg = state.webContents.debugger
    try {
      if (kind === 'cookie') {
        await dbg.sendCommand('Network.deleteCookies', {
          name: key,
          domain,
          path,
          url: state.webContents.getURL()
        })
        return true
      }
      const target = kind === 'localStorage' ? 'localStorage' : 'sessionStorage'
      await dbg.sendCommand('Runtime.evaluate', {
        expression: `${target}.removeItem(${JSON.stringify(key)})`
      })
      return true
    } catch {
      return false
    }
  }

  // ==================== Internal CDP Wiring ====================
  private async ensureAttached(state: TabCdpState): Promise<boolean> {
    if (state.webContents.isDestroyed()) return false
    if (state.attached && state.webContents.debugger.isAttached()) return true

    try {
      state.webContents.debugger.attach('1.3')
      state.attached = true

      state.detachListener = (_ev, _reason) => {
        state.attached = false
        state.xRayEnabled = false
        state.devtoolsEnabled = false
        state.pickerActive = false
        state.domRoot = null
        state.domNodeMap.clear()
        state.domParentMap.clear()
        state.pendingXRay.clear()
        this.onTabXRayChange(state.tabId, false, state.captures.length)
        this.onDevToolsEvent?.({ tabId: state.tabId, type: 'picker-state', active: false })
      }
      state.webContents.debugger.on('detach', state.detachListener)
      return true
    } catch {
      state.attached = false
      return false
    }
  }

  private ensureMessageListener(state: TabCdpState): void {
    if (state.messageListener) return
    state.messageListener = (_ev, method, params) => {
      this.handleCdpMessage(state, method, params)
    }
    state.webContents.debugger.on('message', state.messageListener)
  }

  private detach(state: TabCdpState): void {
    if (state.webContents.isDestroyed()) return
    try {
      if (state.messageListener) {
        state.webContents.debugger.removeListener('message', state.messageListener)
      }
      if (state.detachListener) {
        state.webContents.debugger.removeListener('detach', state.detachListener)
      }
      if (state.webContents.debugger.isAttached()) {
        state.webContents.debugger.detach()
      }
    } catch {
      // Ignore detach cleanup errors on destroyed targets
    }
    state.messageListener = undefined
    state.detachListener = undefined
    state.attached = false
    state.xRayEnabled = false
    state.devtoolsEnabled = false
    state.pickerActive = false
    state.domRoot = null
    state.domNodeMap.clear()
    state.domParentMap.clear()
    state.pendingXRay.clear()
    state.childNodesWaiters.clear()
  }

  private async enableXRay(state: TabCdpState): Promise<boolean> {
    const ok = await this.ensureAttached(state)
    if (!ok) return false
    this.ensureMessageListener(state)

    try {
      await state.webContents.debugger.sendCommand('Network.enable', {
        maxResourceBufferSize: 1024 * 1024 * 4,
        maxTotalBufferSize: 1024 * 1024 * 16,
        maxPostDataSize: 65536
      })
      state.xRayEnabled = true
      return true
    } catch {
      state.xRayEnabled = false
      return false
    }
  }

  private async disableXRay(state: TabCdpState): Promise<void> {
    state.xRayEnabled = false
    state.pendingXRay.clear()
    if (
      !state.devtoolsEnabled &&
      !state.webContents.isDestroyed() &&
      state.webContents.debugger.isAttached()
    ) {
      try {
        await state.webContents.debugger.sendCommand('Network.disable')
      } catch {
        // Ignore
      }
    }
  }

  private pushConsoleEntry(state: TabCdpState, entry: DevToolsConsoleEntry): void {
    state.consoleEntries.push(entry)
    if (state.consoleEntries.length > MAX_CONSOLE_ENTRIES) {
      state.consoleEntries.shift()
    }
    this.onDevToolsEvent?.({ tabId: state.tabId, type: 'console-added', entry })
  }

  private upsertNetworkEntry(
    state: TabCdpState,
    entry: DevToolsNetworkEntry,
    replacedRequestId?: string
  ): void {
    if (!state.networkMap.has(entry.requestId)) {
      state.networkOrder.push(entry.requestId)
      const cap = state.devtoolsEnabled ? MAX_NETWORK_ENTRIES_ACTIVE : MAX_NETWORK_ENTRIES_PASSIVE
      if (state.networkOrder.length > cap) {
        this.trimTabNetworkBuffer(state, cap)
      }
    }
    state.networkMap.set(entry.requestId, entry)
    state.lastNetworkActivityAt = Date.now()
    // Passive consumers read the bounded snapshot and idle timestamp directly.
    if (!state.devtoolsEnabled && !state.xRayEnabled) return
    this.onDevToolsEvent?.({
      tabId: state.tabId,
      type: 'network-updated',
      entry: { ...entry },
      replacedRequestId
    })
  }

  private async fetchRequestPostData(state: TabCdpState, requestId: string): Promise<void> {
    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
    try {
      const res = (await state.webContents.debugger.sendCommand('Network.getRequestPostData', {
        requestId
      })) as { postData?: string }
      if (!res.postData) return
      const entry = state.networkMap.get(requestId)
      if (entry) {
        entry.postData = res.postData.slice(0, 16_000)
        this.upsertNetworkEntry(state, entry)
      }
    } catch {
      // Request post data unavailable
    }
  }

  private handleCdpMessage(
    state: TabCdpState,
    method: string,
    params: Record<string, unknown>
  ): void {
    // 1. Live DOM Cache Synchronization
    if (method === 'DOM.setChildNodes') {
      const parentId = Number(params.parentId ?? 0)
      const nodes = Array.isArray(params.nodes)
        ? (params.nodes as RawCdpDomNode[])
            .map((n) => serializeDomNode(n))
            .filter((n): n is DevToolsDomNode => n !== null)
        : []

      const parentNode = state.domNodeMap.get(parentId)
      if (parentNode) {
        parentNode.children = nodes
        parentNode.childNodeCount = nodes.length
        for (const child of nodes) {
          this.indexDomSubtree(state, child, parentId)
        }
      }

      const waiter = state.childNodesWaiters.get(parentId)
      if (waiter) {
        state.childNodesWaiters.delete(parentId)
        waiter(nodes)
      }
      return
    }

    if (method === 'DOM.documentUpdated') {
      state.domRoot = null
      state.domNodeMap.clear()
      state.domParentMap.clear()
      if (state.devtoolsEnabled) {
        this.onDevToolsEvent?.({ tabId: state.tabId, type: 'dom-invalidated' })
      }
      return
    }

    // 1.5 Native JavaScript Dialogs (alert / confirm / prompt / beforeunload) — never deadlock MCP!
    if (method === 'Page.javascriptDialogOpening') {
      const dialogType = String(params.type ?? 'alert')
      const message = String(params.message ?? '')
      const url = String(params.url ?? '')
      const defaultPrompt = typeof params.defaultPrompt === 'string' ? params.defaultPrompt : undefined
      const policy = state.dialogPolicy
      const handled = policy !== 'manual'
      const action: 'accept' | 'dismiss' | undefined =
        policy === 'accept' ? 'accept' : policy === 'dismiss' ? 'dismiss' : undefined
      state.dialogHistory.push({
        type: dialogType,
        message,
        url,
        defaultPrompt,
        handled,
        action,
        timestamp: Date.now()
      })
      if (state.dialogHistory.length > 20) {
        state.dialogHistory.shift()
      }
      if (handled && !state.webContents.isDestroyed() && state.webContents.debugger.isAttached()) {
        void state.webContents.debugger
          .sendCommand('Page.handleJavaScriptDialog', {
            accept: policy === 'accept',
            ...(policy === 'accept' && dialogType === 'prompt'
              ? { promptText: state.dialogPromptText || defaultPrompt || '' }
              : {})
          })
          .catch(() => {})
      }
      return
    }

    // 2. Live Element Picker Callback (NO DOM.getDocument reset — keeps nodeIds 100% live!)
    if (method === 'Overlay.inspectNodeRequested') {
      const backendNodeId = Number(params.backendNodeId ?? 0)
      state.pickerActive = false
      void (async () => {
        try {
          if (!state.webContents.isDestroyed() && state.webContents.debugger.isAttached()) {
            await state.webContents.debugger.sendCommand('Overlay.setInspectMode', {
              mode: 'none'
            })
            if (backendNodeId > 0) {
              const resolved = await this.resolveNodePathAndEmit(state, { backendNodeId })
              if (resolved && resolved.nodeId > 0) {
                await this.highlightDomNode(state.tabId, resolved.nodeId)
                setTimeout(() => void this.highlightDomNode(state.tabId, null), 1200)
                this.onDevToolsEvent?.({
                  tabId: state.tabId,
                  type: 'dom-inspected',
                  nodeId: resolved.nodeId,
                  pathNodeIds: resolved.pathNodeIds,
                  root: resolved.root
                })
              }
            }
          }
        } catch {
          // Ignore picker race
        } finally {
          this.onDevToolsEvent?.({ tabId: state.tabId, type: 'picker-state', active: false })
        }
      })()
      return
    }

    // 3. Console & Exceptions
    if (state.devtoolsEnabled && method === 'Runtime.consoleAPICalled') {
      const rawType = String(params.type ?? 'log')
      const level: DevToolsConsoleEntry['level'] =
        rawType === 'warning'
          ? 'warn'
          : rawType === 'error' || rawType === 'assert'
            ? 'error'
            : rawType === 'info'
              ? 'info'
              : rawType === 'debug'
                ? 'debug'
                : 'log'
      const args = Array.isArray(params.args) ? (params.args as Array<Record<string, unknown>>) : []
      const text = args.map((a) => formatRemoteObject(a)).join(' ')
      const stack = params.stackTrace as
        | { callFrames?: Array<{ url?: string; lineNumber?: number }> }
        | undefined
      const topFrame = stack?.callFrames?.[0]
      const source = topFrame?.url
        ? `${topFrame.url.split('/').pop() || topFrame.url}:${(topFrame.lineNumber ?? 0) + 1}`
        : undefined
      this.pushConsoleEntry(state, {
        id: `con-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level,
        text: text || `(${rawType})`,
        source,
        timestamp: Date.now()
      })
      return
    }

    if (state.devtoolsEnabled && method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails as
        | {
            text?: string
            url?: string
            lineNumber?: number
            exception?: Record<string, unknown>
          }
        | undefined
      const text =
        formatRemoteObject(details?.exception) || details?.text || 'Uncaught JavaScript Exception'
      const source = details?.url
        ? `${details.url.split('/').pop() || details.url}:${(details.lineNumber ?? 0) + 1}`
        : undefined
      this.pushConsoleEntry(state, {
        id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level: 'error',
        text,
        source,
        timestamp: Date.now()
      })
      return
    }

    if (state.devtoolsEnabled && method === 'Log.entryAdded') {
      const logEntry = params.entry as
        | { level?: string; text?: string; url?: string; lineNumber?: number }
        | undefined
      if (!logEntry?.text) return
      const level: DevToolsConsoleEntry['level'] =
        logEntry.level === 'error'
          ? 'error'
          : logEntry.level === 'warning'
            ? 'warn'
            : logEntry.level === 'info'
              ? 'info'
              : 'log'
      this.pushConsoleEntry(state, {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level,
        text: logEntry.text,
        source: logEntry.url
          ? `${logEntry.url.split('/').pop() || logEntry.url}:${logEntry.lineNumber ?? 0}`
          : undefined,
        timestamp: Date.now()
      })
      return
    }

    // 4. Complete HTTP & HTTPS Network Capture (Including ExtraInfo Wire Headers, Redirects, POST Data, TLS & Timing)
    if (method === 'Network.requestWillBeSent') {
      const requestId = String(params.requestId ?? '')
      const req = params.request as
        | {
            url?: string
            method?: string
            headers?: Record<string, unknown>
            postData?: string
            hasPostData?: boolean
          }
        | undefined
      if (!requestId || !req?.url) return

      const existingXRay = state.pendingXRay.get(requestId)
      if (existingXRay && req.method) {
        existingXRay.method = req.method
      }

      if (state.devtoolsEnabled) {
        let prev = state.networkMap.get(requestId)
        let replacedRequestId: string | undefined

        // If webRequest created a passive row milliseconds earlier for this exact (url, method), upgrade it in-place!
        if (!prev) {
          const now = Date.now()
          for (let i = state.networkOrder.length - 1; i >= Math.max(0, state.networkOrder.length - 20); i--) {
            const candidateKey = state.networkOrder[i]
            if (!candidateKey.startsWith('wr-')) continue
            const wrEntry = state.networkMap.get(candidateKey)
            if (
              wrEntry &&
              wrEntry.url === req.url &&
              wrEntry.method === (req.method || 'GET') &&
              now - wrEntry.startTime < 2500
            ) {
              const wrNum = Number(candidateKey.slice(3))
              state.networkMap.delete(candidateKey)
              state.networkOrder[i] = requestId
              if (Number.isFinite(wrNum)) state.wrIdToKey.set(wrNum, requestId)
              state.pairedCdpKeys.add(requestId)
              replacedRequestId = candidateKey
              prev = wrEntry
              break
            }
          }
        }

        const redirectResp = params.redirectResponse as
          | { url?: string; status?: number }
          | undefined
        const redirectChain = [...(prev?.redirectChain ?? [])]
        if (redirectResp?.url) {
          redirectChain.push({
            url: redirectResp.url,
            status: redirectResp.status ?? 302
          })
        }

        const bufferedExtraReq = state.extraReqHeaders.get(requestId)
        const reqHeaders = mergeHeaders(
          mergeHeaders(prev?.requestHeaders, normalizeHeaders(req.headers)),
          bufferedExtraReq
        )
        const entry: DevToolsNetworkEntry = {
          requestId,
          url: req.url,
          method: req.method || 'GET',
          status: prev?.status ?? 0,
          statusText: prev?.statusText ?? '',
          protocol: prev?.protocol,
          resourceType: String(params.type ?? prev?.resourceType ?? 'Other'),
          mimeType: prev?.mimeType ?? '',
          size: prev?.size ?? 0,
          decodedSize: prev?.decodedSize ?? 0,
          durationMs: prev?.durationMs ?? 0,
          startTime: prev?.startTime ?? Date.now(),
          finished: false,
          source: 'cdp',
          remoteAddress: prev?.remoteAddress,
          fromCache: prev?.fromCache,
          redirectChain: redirectChain.length > 0 ? redirectChain : undefined,
          requestHeaders: reqHeaders,
          responseHeaders: prev?.responseHeaders,
          postData: req.postData?.slice(0, 16_000) || prev?.postData,
          hasPostData: Boolean(req.hasPostData || req.postData || prev?.postData)
        }
        this.upsertNetworkEntry(state, entry, replacedRequestId)

        if (req.hasPostData && !entry.postData) {
          void this.fetchRequestPostData(state, requestId)
        }
      }
      return
    }

    if (method === 'Network.requestWillBeSentExtraInfo') {
      const requestId = String(params.requestId ?? '')
      if (!requestId) return
      const extraHeaders = normalizeHeaders(params.headers as Record<string, unknown> | undefined)
      if (Object.keys(extraHeaders).length === 0) return

      const prevBuf = state.extraReqHeaders.get(requestId)
      state.extraReqHeaders.set(requestId, mergeHeaders(prevBuf, extraHeaders))
      if (state.extraReqHeaders.size > 400) {
        const firstKey = state.extraReqHeaders.keys().next().value
        if (firstKey) state.extraReqHeaders.delete(firstKey)
      }

      const entry = state.networkMap.get(requestId)
      if (entry) {
        entry.requestHeaders = mergeHeaders(entry.requestHeaders, extraHeaders)
        this.upsertNetworkEntry(state, entry)
      }
      return
    }

    if (method === 'Network.responseReceived') {
      const requestId = String(params.requestId ?? '')
      const response = params.response as
        | {
            url?: string
            status?: number
            statusText?: string
            protocol?: string
            mimeType?: string
            headers?: Record<string, unknown>
            headersText?: string
            remoteIPAddress?: string
            remotePort?: number
            fromDiskCache?: boolean
            fromServiceWorker?: boolean
            timing?: Record<string, unknown>
            securityDetails?: Record<string, unknown>
          }
        | undefined
      if (!requestId || !response?.url) return

      const status = response.status ?? 0
      const mimeType = response.mimeType ?? ''

      if (state.xRayEnabled && status >= 200 && status < 400 && isJsonContentType(mimeType)) {
        const net = state.networkMap.get(requestId)
        state.pendingXRay.set(requestId, {
          url: sanitizeUrlForCapture(response.url),
          method: net?.method || 'GET',
          status,
          contentType: mimeType
        })
      }

      if (state.devtoolsEnabled) {
        const prev = state.networkMap.get(requestId)
        const bufferedExtraRes = state.extraResHeaders.get(requestId)
        const baseResHeaders = mergeHeaders(
          parseRawHeadersText(response.headersText),
          normalizeHeaders(response.headers)
        )
        const mergedResHeaders = mergeHeaders(
          mergeHeaders(prev?.responseHeaders, baseResHeaders),
          bufferedExtraRes?.headers
        )
        const remoteAddress = response.remoteIPAddress
          ? response.remotePort
            ? `${response.remoteIPAddress}:${response.remotePort}`
            : response.remoteIPAddress
          : prev?.remoteAddress

        const updated: DevToolsNetworkEntry = {
          requestId,
          url: response.url,
          method: prev?.method || 'GET',
          status: bufferedExtraRes?.statusCode || status,
          statusText: response.statusText || '',
          protocol: response.protocol || prev?.protocol,
          resourceType: String(params.type ?? prev?.resourceType ?? 'Other'),
          mimeType,
          size: prev?.size ?? 0,
          decodedSize: prev?.decodedSize ?? 0,
          durationMs: prev ? Math.max(1, Date.now() - prev.startTime) : 0,
          startTime: prev?.startTime ?? Date.now(),
          finished: false,
          source: 'cdp',
          remoteAddress,
          fromCache: Boolean(response.fromDiskCache),
          fromServiceWorker: Boolean(response.fromServiceWorker),
          redirectChain: prev?.redirectChain,
          requestHeaders: prev?.requestHeaders,
          responseHeaders: mergedResHeaders,
          postData: prev?.postData,
          hasPostData: prev?.hasPostData,
          timing: extractTiming(response.timing) ?? prev?.timing,
          securityDetails: extractSecurityDetails(response.securityDetails) ?? prev?.securityDetails
        }
        this.upsertNetworkEntry(state, updated)
      }
      return
    }

    if (method === 'Network.responseReceivedExtraInfo') {
      const requestId = String(params.requestId ?? '')
      if (!requestId) return
      const statusCode = Number(params.statusCode ?? 0) || undefined
      const extraHeaders = mergeHeaders(
        parseRawHeadersText(params.headersText as string | undefined),
        normalizeHeaders(params.headers as Record<string, unknown> | undefined)
      )

      state.extraResHeaders.set(requestId, { headers: extraHeaders, statusCode })
      if (state.extraResHeaders.size > 400) {
        const firstKey = state.extraResHeaders.keys().next().value
        if (firstKey) state.extraResHeaders.delete(firstKey)
      }

      const entry = state.networkMap.get(requestId)
      if (entry) {
        entry.responseHeaders = mergeHeaders(entry.responseHeaders, extraHeaders)
        if (statusCode && !entry.status) entry.status = statusCode
        this.upsertNetworkEntry(state, entry)
      }
      return
    }

    if (method === 'Network.dataReceived') {
      if (!state.devtoolsEnabled) return
      const requestId = String(params.requestId ?? '')
      const dataLength = Number(params.dataLength ?? 0)
      const encodedDataLength = Number(params.encodedDataLength ?? 0)
      const prev = state.networkMap.get(requestId)
      if (prev) {
        prev.decodedSize = (prev.decodedSize ?? 0) + dataLength
        if (encodedDataLength > 0) prev.size = (prev.size ?? 0) + encodedDataLength
      }
      return
    }

    if (method === 'Network.loadingFinished') {
      const requestId = String(params.requestId ?? '')
      const encodedDataLength = Number(params.encodedDataLength ?? 0)

      if (state.devtoolsEnabled) {
        const prev = state.networkMap.get(requestId)
        if (prev) {
          const totalMs = Math.max(1, Date.now() - prev.startTime)
          const timing = prev.timing
            ? {
                ...prev.timing,
                downloadMs: Math.max(
                  0,
                  totalMs -
                    prev.timing.dnsMs -
                    prev.timing.connectMs -
                    prev.timing.sslMs -
                    prev.timing.waitMs
                )
              }
            : undefined
          this.upsertNetworkEntry(state, {
            ...prev,
            size: encodedDataLength || prev.size || prev.decodedSize || 0,
            durationMs: totalMs,
            timing,
            finished: true
          })
        }
      }

      const meta = state.pendingXRay.get(requestId)
      if (meta && state.xRayEnabled) {
        state.pendingXRay.delete(requestId)
        void this.fetchXRayResponseBody(state, requestId, meta)
      }
      return
    }

    if (method === 'Network.loadingFailed') {
      const requestId = String(params.requestId ?? '')
      state.pendingXRay.delete(requestId)
      if (state.devtoolsEnabled) {
        const prev = state.networkMap.get(requestId)
        if (prev) {
          const blocked = params.blockedReason ? ` (${String(params.blockedReason)})` : ''
          this.upsertNetworkEntry(state, {
            ...prev,
            finished: true,
            failed: true,
            errorText: `${String(params.errorText ?? 'Failed')}${blocked}`,
            durationMs: Math.max(1, Date.now() - prev.startTime)
          })
        }
      }
    }
  }

  private async fetchXRayResponseBody(
    state: TabCdpState,
    requestId: string,
    meta: PendingXRayRequest
  ): Promise<void> {
    if (state.webContents.isDestroyed() || !state.webContents.debugger.isAttached()) return
    try {
      const res = (await state.webContents.debugger.sendCommand('Network.getResponseBody', {
        requestId
      })) as { body?: string; base64Encoded?: boolean }

      if (!res.body || res.base64Encoded) return
      const raw = res.body.trim()
      if (raw.length < 2 || (!raw.startsWith('{') && !raw.startsWith('['))) return

      let formatted = raw
      try {
        const parsed = JSON.parse(raw)
        formatted = JSON.stringify(parsed, null, 2)
      } catch {
        // Keep raw JSON string
      }

      const bodyText =
        formatted.length > MAX_BODY_CHARS
          ? `${formatted.slice(0, MAX_BODY_CHARS)}\n... [truncated ${formatted.length - MAX_BODY_CHARS} chars]`
          : formatted

      const item: XRayCaptureItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        tabId: state.tabId,
        url: meta.url,
        method: meta.method,
        status: meta.status,
        contentType: meta.contentType,
        size: raw.length,
        timestamp: Date.now(),
        preview: raw.slice(0, 140).replace(/\s+/g, ' '),
        bodyText
      }

      state.captures.push(item)
      if (state.captures.length > MAX_CAPTURES_PER_TAB) {
        state.captures.shift()
      }
      this.onTabXRayChange(state.tabId, state.xRayEnabled, state.captures.length)
    } catch {
      // Response may already be evicted by Chromium
    }
  }
}
