import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { TabGroupColorId } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'

export function registerTabsIpc(registry: WindowRegistry): void {
  // Tabs & Navigation
  ipcMain.handle(IPC.TAB_CREATE, (e, url?: string, activate = true) =>
    registry.resolve(e.sender).createTab(url || 'lucent://newtab', activate)
  )
  ipcMain.handle(IPC.TAB_SWITCH, (e, tabId: string) => {
    const local = registry.resolve(e.sender)
    const owner = local.getTabInfo(tabId) ? local : registry.normalWindows().find(m => m.getTabInfo(tabId))
    if (!owner) throw Error('目标网页已关闭')
    owner.switchTab(tabId)
    if (local !== owner) owner.window.focus()
  })
  ipcMain.handle(IPC.TAB_CLOSE, (e, tabId: string) => registry.resolve(e.sender).closeTab(tabId))
  ipcMain.handle(IPC.TAB_CLOSE_OTHERS, (e, tabId: string) =>
    registry.resolve(e.sender).closeOtherTabs(tabId)
  )
  ipcMain.handle(IPC.TAB_CLOSE_RIGHT, (e, tabId: string) =>
    registry.resolve(e.sender).closeTabsToRight(tabId)
  )
  ipcMain.handle(IPC.TAB_DUPLICATE, (e, tabId: string) =>
    registry.resolve(e.sender).duplicateTab(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_PIN, (e, tabId: string) =>
    registry.resolve(e.sender).togglePinTab(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_MUTE, (e, tabId: string) =>
    registry.resolve(e.sender).toggleMuteTab(tabId)
  )
  ipcMain.handle(IPC.TAB_HIBERNATE, (e, tabId: string) =>
    registry.resolve(e.sender).hibernateTab(tabId, true)
  )
  ipcMain.handle(IPC.TAB_HIBERNATE_OTHERS, (e) =>
    registry.resolve(e.sender).hibernateBackgroundTabs(false)
  )
  ipcMain.handle(IPC.TAB_REOPEN_CLOSED, (e) => registry.resolve(e.sender).reopenClosedTab())
  ipcMain.handle(
    IPC.TAB_REORDER,
    (
      e,
      tabId: string,
      targetTabId: string,
      position: 'before' | 'after' = 'before',
      targetGroupId?: string | null
    ) => {
      registry.resolve(e.sender).reorderTab(tabId, targetTabId, position, targetGroupId)
    }
  )
  ipcMain.handle(IPC.TAB_DETACH_WINDOW, (e, tabId: string) =>
    registry.resolve(e.sender).detachTabToNewWindow(tabId)
  )
  ipcMain.handle(IPC.TAB_CYCLE, (e, direction: 1 | -1) =>
    registry.resolve(e.sender).cycleTab(direction === -1 ? -1 : 1)
  )
  ipcMain.handle(IPC.TAB_SWITCH_INDEX, (e, oneBasedIndex: number) =>
    registry.resolve(e.sender).switchTabByIndex(Number(oneBasedIndex) || 1)
  )
  ipcMain.handle(IPC.TAB_SAVE_AS, (e, tabId?: string) =>
    registry.resolve(e.sender).savePageAs(tabId)
  )
  ipcMain.handle(IPC.TAB_EXPORT_PDF, (e, tabId?: string) =>
    registry.resolve(e.sender).exportPageToPdf(tabId)
  )
  ipcMain.handle(IPC.TAB_VIEW_SOURCE, (e, tabId?: string) =>
    registry.resolve(e.sender).viewPageSource(tabId)
  )
  ipcMain.handle(IPC.TAB_TOGGLE_PIP, (e, tabId?: string) =>
    registry.resolve(e.sender).togglePictureInPicture(tabId)
  )

  // Tab Groups & Auto-Organize
  ipcMain.handle(
    IPC.TAB_GROUP_CREATE,
    (
      e,
      tabId?: string,
      name?: string,
      color?: TabGroupColorId,
      openEditor?: { x?: number; y?: number }
    ) => registry.resolve(e.sender).createTabGroup(tabId, name, color, openEditor)
  )
  ipcMain.handle(
    IPC.TAB_GROUP_UPDATE,
    (
      e,
      groupId: string,
      patch: { name?: string; color?: TabGroupColorId; collapsed?: boolean }
    ) => registry.resolve(e.sender).updateTabGroup(groupId, patch || {})
  )
  ipcMain.handle(IPC.TAB_GROUP_TOGGLE_COLLAPSE, (e, groupId: string) =>
    registry.resolve(e.sender).toggleTabGroupCollapsed(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_ASSIGN_TAB, (e, tabId: string, groupId: string | null) =>
    registry.resolve(e.sender).assignTabToGroup(tabId, groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_NEW_TAB, (e, groupId: string, url?: string) =>
    registry.resolve(e.sender).createTabInGroup(groupId, url)
  )
  ipcMain.handle(IPC.TAB_GROUP_UNGROUP, (e, groupId: string) =>
    registry.resolve(e.sender).ungroupTabs(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_CLOSE, (e, groupId: string) =>
    registry.resolve(e.sender).closeTabGroup(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_HIBERNATE, (e, groupId: string) =>
    registry.resolve(e.sender).hibernateTabGroup(groupId)
  )
  ipcMain.handle(IPC.TAB_GROUP_AUTO_BY_DOMAIN, (e) =>
    registry.resolve(e.sender).autoGroupTabsByDomain()
  )
  ipcMain.handle(IPC.TAB_DEDUPLICATE, (e) => registry.resolve(e.sender).deduplicateTabs())
}
