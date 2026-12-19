import type { WindowRegistry } from '@main/window/window-registry'
import { registerWindowIpc } from './window-ipc'
import { registerTabsIpc } from './tabs-ipc'
import { registerSpacesIpc } from './spaces-ipc'
import { registerLibraryIpc } from './library-ipc'
import { registerDevtoolsIpc } from './devtools-ipc'
import { registerOverlaysIpc } from './overlays-ipc'
import { registerChatIpc } from './chat-ipc'
import { registerSettingsIpc } from './settings-ipc'
import { registerCredentialsIpc } from './credentials-ipc'
import { registerAutomationIpc } from './automation-ipc'
import { registerWorkspaceIpc } from './workspace-ipc'
import { registerToolsIpc } from './tools-ipc'
import { registerSyncIpc } from './sync-ipc'

export function registerIpcHandlers(registry: WindowRegistry): void {
  registerWindowIpc(registry)
  registerTabsIpc(registry)
  registerSpacesIpc(registry)
  registerLibraryIpc(registry)
  registerDevtoolsIpc(registry)
  registerOverlaysIpc(registry)
  registerChatIpc(registry)
  registerSettingsIpc(registry)
  registerCredentialsIpc(registry)
  registerAutomationIpc(registry)
  registerWorkspaceIpc(registry)
  registerToolsIpc(registry)
  registerSyncIpc(registry)
}
