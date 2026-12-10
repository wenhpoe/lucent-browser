import { app, BaseWindow, BrowserWindow, globalShortcut, session } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { CustomShortcutsConfig } from '@shared/types'
import { LUCENT_PARTITION } from '@main/session/session-manager'
import { getLucentAppIcon } from '@main/window/app-icon'

const DEFAULT_SHORTCUTS: CustomShortcutsConfig = {
  bossKey: 'Alt+Shift+H',
  commandPalette: 'CommandOrControl+K',
  screenshot: 'Alt+Shift+S',
  dropShelf: 'Alt+D',
  miniWindow: 'Alt+Shift+M',
  focusMode: 'Alt+Shift+F'
}

export class ShortcutsAndMiniWindowManager {
  private filePath: string
  private shortcuts: CustomShortcutsConfig
  private miniWindows = new Set<BrowserWindow>()
  private bossHidden = false
  private registeredBossKey = ''

  constructor(private getAllMainWindows: () => BaseWindow[]) {
    this.filePath = join(app.getPath('userData'), 'lucent-shortcuts.json')
    this.shortcuts = this.load()
    this.registerGlobalBossKey()
  }

  private load(): CustomShortcutsConfig {
    try {
      if (!existsSync(this.filePath)) return { ...DEFAULT_SHORTCUTS }
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<CustomShortcutsConfig>
      return { ...DEFAULT_SHORTCUTS, ...parsed }
    } catch {
      return { ...DEFAULT_SHORTCUTS }
    }
  }

  private saveFile(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.shortcuts, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  getShortcuts(): CustomShortcutsConfig {
    return { ...this.shortcuts }
  }

  saveShortcuts(patch: Partial<CustomShortcutsConfig>): CustomShortcutsConfig {
    this.shortcuts = { ...this.shortcuts, ...patch }
    this.saveFile()
    this.registerGlobalBossKey()
    return this.getShortcuts()
  }

  private registerGlobalBossKey(): void {
    try {
      if (this.registeredBossKey) {
        globalShortcut.unregister(this.registeredBossKey)
        this.registeredBossKey = ''
      }
      const key = (this.shortcuts.bossKey || '').trim()
      if (!key) return
      const ok = globalShortcut.register(key, () => this.toggleBossHide())
      if (ok) this.registeredBossKey = key
    } catch {
      // Ignore invalid OS shortcut strings
    }
  }

  toggleBossHide(): void {
    const wins = [...this.getAllMainWindows(), ...Array.from(this.miniWindows)].filter(
      (w) => !w.isDestroyed()
    )
    if (!this.bossHidden) {
      for (const w of wins) {
        w.hide()
      }
      this.bossHidden = true
    } else {
      for (const w of wins) {
        w.show()
      }
      if (wins[0]) wins[0].focus()
      this.bossHidden = false
    }
  }

  /**
   * Opens any URL inside a sleek, always-on-top floating Mini-Browser Window
   * sharing Lucent's real logged-in session!
   */
  openMiniWindow(url: string, title?: string, partition = LUCENT_PARTITION): boolean {
    if (!url || !/^https?:\/\//i.test(url)) return false
    const ses = session.fromPartition(partition)
    const mini = new BrowserWindow({
      width: 440,
      height: 620,
      minWidth: 320,
      minHeight: 260,
      alwaysOnTop: true,
      title: title ? `${title} · Lucent 悬浮小窗` : 'Lucent 悬浮小窗',
      icon: getLucentAppIcon(),
      autoHideMenuBar: true,
      backgroundColor: '#0f172a',
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    mini.setAlwaysOnTop(true, 'floating')
    this.miniWindows.add(mini)
    mini.on('closed', () => {
      this.miniWindows.delete(mini)
    })

    // Inject a tiny sleek floating opacity + pin badge bar at top-right of mini window
    mini.webContents.on('did-finish-load', () => {
      if (mini.isDestroyed()) return
      void mini.webContents
        .executeJavaScript(`(() => {
          if (document.getElementById('__lucent_mini_bar__')) return;
          const bar = document.createElement('div');
          bar.id = '__lucent_mini_bar__';
          bar.style.cssText = 'position:fixed;top:8px;right:10px;z-index:2147483647;display:flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:rgba(15,23,42,0.82);color:#e2e8f0;font:500 11px/1.2 -apple-system,Segoe UI,sans-serif;border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(10px);opacity:0.45;transition:opacity 0.2s;';
          bar.onmouseenter = () => { bar.style.opacity = '1'; };
          bar.onmouseleave = () => { bar.style.opacity = '0.45'; };
          bar.textContent = '📌 Lucent 置顶小窗';
          (document.body || document.documentElement).appendChild(bar);
        })()`)
        .catch(() => {})
    })

    void mini.loadURL(url)
    return true
  }

  dispose(): void {
    try {
      if (this.registeredBossKey) {
        globalShortcut.unregister(this.registeredBossKey)
        this.registeredBossKey = ''
      }
    } catch {
      // Ignore
    }
    for (const w of Array.from(this.miniWindows)) {
      try {
        if (!w.isDestroyed()) w.close()
      } catch {
        // Ignore
      }
    }
    this.miniWindows.clear()
  }
}
