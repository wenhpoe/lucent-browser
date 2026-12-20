import { WebContentsView, type WebContents } from 'electron'
import { join } from 'node:path'
import type { BrowserManager } from './browser-manager'
import { IPC } from '@shared/ipc-channels'
import type { Appearance } from '@shared/glass'

// This small surface stays above native page views without intercepting the rest of the page.
export class UtilityOverlay {
  private view?: WebContentsView
  private message = ''
  private timer?: NodeJS.Timeout
  private ready = false
  private signature = ''

  constructor(private browser: BrowserManager) {}

  owns(wc: WebContents): boolean {
    return this.view?.webContents === wc
  }

  private seq = 0
  private undo?: { id: number; run: () => void }

  runUndo(id?: number): void {
    if (!this.undo || this.undo.id !== id) return
    const { run } = this.undo
    this.show('')
    run()
  }

  show(message: string, undo?: () => void): void {
    this.undo = undo ? { id: ++this.seq, run: undo } : undefined
    this.message = message.slice(0, 200)
    clearTimeout(this.timer)
    if (message) this.timer = setTimeout(() => this.show(''), undo ? 5500 : 3200)
    this.render()
  }

  restoreStack(): void {
    if (!this.view || !this.signature || this.view.webContents.isDestroyed()) return
    const root = this.browser.window.contentView
    if (root.children.at(-1) !== this.view) root.addChildView(this.view)
  }

  syncAppearance(appearance: Appearance): void {
    if (this.ready && this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.send(IPC.APPEARANCE, appearance)
    }
  }

  render(): void {
    const owner = this.browser
    if (owner.window.isDestroyed()) return
    const { split, tiled } = owner.utilityLayout()
    if (!tiled && !this.message) {
      this.view?.setVisible(false)
      this.signature = ''
      return
    }
    if (!this.view) this.create()
    if (!this.ready || !this.view) return
    const [w, h] = owner.window.getContentSize()
    const width = Math.min(w, this.message ? Math.min(520, Math.max(240, this.message.length * 14 + 120)) : 210)
    const height = (this.message ? 44 : 0) + (tiled ? 40 : 0) + 4
    const payload = { mode: 'utility', message: this.message, undoId: this.undo?.id, split, tiled, theme: owner.settings.get().theme }
    const signature = JSON.stringify([w, h, payload])
    if (this.signature === signature) return
    this.signature = signature
    this.view.setBounds({ x: Math.floor((w - width) / 2), y: h - height - 12, width, height })
    owner.window.contentView.addChildView(this.view)
    this.view.setVisible(true)
    this.syncAppearance(owner.getAppearance())
    this.view.webContents.send(IPC.OVERLAY_UPDATE, payload)
  }

  private create(): void {
    const view = new WebContentsView({ webPreferences: {
      preload: join(__dirname, '../preload/overlay-preload.cjs'), contextIsolation: true, sandbox: true
    } })
    this.view = view
    view.setBackgroundColor('#00000000')
    const dev = process.env.ELECTRON_RENDERER_URL
    const load = dev ? view.webContents.loadURL(dev + '/overlay.html') :
      view.webContents.loadFile(join(__dirname, '../renderer/overlay.html'))
    void load.then(() => {
      if (view !== this.view) return
      this.ready = true
      this.render()
    }).catch(error => {
      if (view === this.view) console.error('Utility overlay load failed', error.message)
    })
  }

  dispose(): void {
    clearTimeout(this.timer)
    this.undo = undefined
    this.view?.webContents.close()
    this.view = undefined
  }
}
