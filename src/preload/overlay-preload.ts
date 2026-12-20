import { contextBridge, ipcRenderer } from 'electron'
import type { Appearance } from '@shared/glass'
import type {
  CommandPaletteAction,
  OverlayPayload,
  OverlayPopoverAction,
  SelectionActionType,
  SelectionPayload
} from '@shared/types'

// Inline string literals to keep sandboxed preload single-file with zero shared chunks
const OVERLAY_UPDATE = 'overlay:update'
const OVERLAY_SELECTION_ACTION = 'overlay:selection-action'
const OVERLAY_COMMAND_EXECUTE = 'overlay:command-execute'
const OVERLAY_CONTEXT_SELECT = 'overlay:context-select'
const OVERLAY_POPOVER_ACTION = 'overlay:popover-action'
const OVERLAY_DISMISS = 'overlay:dismiss'
const FIND_QUERY = 'find:query'
const FIND_NEXT = 'find:next'
const FIND_STOP = 'find:stop'

export interface LucentOverlayAPI {
  navigationHint: (kind: 'tab' | 'url', value: string) => void
  onAppearance: (cb: (next: Appearance) => void) => () => void
  platform: NodeJS.Platform
  utilityAction: (action: 'swap' | 'close' | 'dismiss' | 'undo', id?: number) => void
  onUpdate: (cb: (payload: OverlayPayload) => void) => () => void
  triggerSelectionAction: (action: SelectionActionType, payload: SelectionPayload) => void
  executeCommand: (action: CommandPaletteAction) => void
  selectContextMenuItem: (menuId: string, itemId: string) => void
  triggerPopoverAction: (action: OverlayPopoverAction) => void
  findQuery: (query: string) => void
  findNext: (forward: boolean) => void
  findStop: () => void
  dismiss: () => void
}

let currentAppearance: Appearance | undefined
const appearanceListeners = new Set<(value: Appearance) => void>()
ipcRenderer.on('ui:appearance', (_event, next: Appearance) => {
  currentAppearance = next
  for (const listener of appearanceListeners) listener(next)
})

let pendingPayload: OverlayPayload | null = null
const updateListeners = new Set<(payload: OverlayPayload) => void>()

ipcRenderer.on(OVERLAY_UPDATE, (_e: Electron.IpcRendererEvent, payload: OverlayPayload) => {
  if (updateListeners.size === 0) {
    pendingPayload = payload
  } else {
    pendingPayload = null
    for (const cb of updateListeners) {
      cb(payload)
    }
  }
})

const api: LucentOverlayAPI = {
  navigationHint: (kind, value) => ipcRenderer.send('navigation:hint', kind, value),
  platform: process.platform,
  onAppearance: cb => {
    appearanceListeners.add(cb)
    if (currentAppearance) cb(currentAppearance)
    return () => { appearanceListeners.delete(cb) }
  },
  utilityAction: (action, id) => ipcRenderer.send('utility:action', action, id),
  onUpdate: (cb) => {
    updateListeners.add(cb)
    if (pendingPayload) {
      const buffered = pendingPayload
      pendingPayload = null
      cb(buffered)
    }
    return () => {
      updateListeners.delete(cb)
    }
  },
  triggerSelectionAction: (action, payload) => {
    ipcRenderer.send(OVERLAY_SELECTION_ACTION, { action, payload })
  },
  executeCommand: (action) => {
    ipcRenderer.send(OVERLAY_COMMAND_EXECUTE, action)
  },
  selectContextMenuItem: (menuId, itemId) => {
    ipcRenderer.send(OVERLAY_CONTEXT_SELECT, { menuId, itemId })
  },
  triggerPopoverAction: (action) => {
    ipcRenderer.send(OVERLAY_POPOVER_ACTION, action)
  },
  findQuery: (query) => {
    ipcRenderer.send(FIND_QUERY, query)
  },
  findNext: (forward) => {
    ipcRenderer.send(FIND_NEXT, forward)
  },
  findStop: () => {
    ipcRenderer.send(FIND_STOP)
  },
  dismiss: () => {
    ipcRenderer.send(OVERLAY_DISMISS)
  }
}

contextBridge.exposeInMainWorld('lucentOverlay', api)
