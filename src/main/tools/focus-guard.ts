import { app, Notification, type WebContents } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { FocusGuardState } from '@shared/types'
import { IPC } from '@shared/ipc-channels'
import type { BrowserManager } from '@main/window/browser-manager'

const DEFAULT_BLOCKLIST = [
  'weibo.com',
  'douyin.com',
  'xiaohongshu.com',
  'bilibili.com',
  'zhihu.com',
  'x.com',
  'twitter.com',
  'reddit.com'
]

export class FocusGuardManager {
  private filePath: string
  private state: FocusGuardState
  private tickTimer: ReturnType<typeof setInterval> | null = null

  constructor(private browser: BrowserManager) {
    this.filePath = join(app.getPath('userData'), 'lucent-focus-guard.json')
    this.state = this.load()
  }

  private load(): FocusGuardState {
    try {
      if (existsSync(this.filePath)) {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<FocusGuardState>
        return {
          active: false,
          endsAt: null,
          durationMinutes: parsed.durationMinutes || 25,
          blocklist: Array.isArray(parsed.blocklist) ? parsed.blocklist : [...DEFAULT_BLOCKLIST],
          tempAllowedUntil: {},
          ambientSound: parsed.ambientSound || 'off',
          sessionsCompleted: parsed.sessionsCompleted || 0
        }
      }
    } catch {
      // Ignore
    }
    return {
      active: false,
      endsAt: null,
      durationMinutes: 25,
      blocklist: [...DEFAULT_BLOCKLIST],
      tempAllowedUntil: {},
      ambientSound: 'off',
      sessionsCompleted: 0
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(
        this.filePath,
        JSON.stringify(
          {
            durationMinutes: this.state.durationMinutes,
            blocklist: this.state.blocklist,
            ambientSound: this.state.ambientSound,
            sessionsCompleted: this.state.sessionsCompleted
          },
          null,
          2
        ),
        'utf-8'
      )
    } catch {
      // Ignore
    }
  }

  private emitState(): void {
    if (!this.browser.chromeView.webContents.isDestroyed()) {
      this.browser.chromeView.webContents.send(IPC.FOCUS_STATE_UPDATED, this.getState())
    }
    this.browser.broadcastState(true)
  }

  getState(): FocusGuardState {
    return {
      ...this.state,
      blocklist: [...this.state.blocklist],
      tempAllowedUntil: { ...this.state.tempAllowedUntil }
    }
  }

  start(durationMinutes = 25, ambientSound?: FocusGuardState['ambientSound']): FocusGuardState {
    const mins = Math.max(1, Math.min(180, Math.round(durationMinutes)))
    this.state.active = true
    this.state.durationMinutes = mins
    this.state.endsAt = Date.now() + mins * 60_000
    if (ambientSound) this.state.ambientSound = ambientSound
    this.save()

    if (this.tickTimer) clearInterval(this.tickTimer)
    this.tickTimer = setInterval(() => {
      if (!this.state.active || !this.state.endsAt) return
      if (Date.now() >= this.state.endsAt) {
        this.completeSession()
      }
    }, 1000)

    // Immediately guard any currently open distracting tab
    for (const t of this.browser.getStateSnapshot().tabs) {
      const wc = this.browser.getTabWebContents(t.id)
      if (wc && !wc.isDestroyed()) {
        void this.enforceOnWebContents(wc, t.url)
      }
    }

    this.browser.sendToast(`已进入专注守护模式（${mins} 分钟）`, 'success')
    this.emitState()
    return this.getState()
  }

  private completeSession(): void {
    this.state.active = false
    this.state.endsAt = null
    this.state.sessionsCompleted += 1
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    this.save()
    this.clearOverlaysOnAllTabs()
    this.browser.sendToast(`🎉 本轮专注完成！累计已完成 ${this.state.sessionsCompleted} 次番茄专注`, 'success')
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: 'Lucent 专注完成',
          body: `太棒了！你刚完成了 ${this.state.durationMinutes} 分钟深度专注。`
        }).show()
      }
    } catch {
      // Ignore
    }
    this.emitState()
  }

  stop(): FocusGuardState {
    this.state.active = false
    this.state.endsAt = null
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    this.clearOverlaysOnAllTabs()
    this.browser.sendToast('已结束专注模式', 'info')
    this.emitState()
    return this.getState()
  }

  updateBlocklist(domains: string[], ambientSound?: FocusGuardState['ambientSound']): FocusGuardState {
    this.state.blocklist = domains
      .map((d) => d.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase())
      .filter(Boolean)
    if (ambientSound) this.state.ambientSound = ambientSound
    this.save()
    this.emitState()
    return this.getState()
  }

  allowTemp(domain: string, minutes = 5): FocusGuardState {
    const clean = domain.replace(/^www\./i, '').toLowerCase()
    this.state.tempAllowedUntil[clean] = Date.now() + minutes * 60_000
    this.clearOverlaysOnAllTabs(clean)
    this.emitState()
    return this.getState()
  }

  isUrlBlocked(url: string): { blocked: boolean; domain: string } {
    if (!this.state.active || !/^https?:\/\//i.test(url)) return { blocked: false, domain: '' }
    let host = ''
    try {
      host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
    } catch {
      return { blocked: false, domain: '' }
    }
    const matched = this.state.blocklist.find((d) => host === d || host.endsWith('.' + d))
    if (!matched) return { blocked: false, domain: host }
    const allowedUntil = this.state.tempAllowedUntil[matched] ?? this.state.tempAllowedUntil[host] ?? 0
    if (Date.now() < allowedUntil) return { blocked: false, domain: matched }
    return { blocked: true, domain: matched }
  }

  async enforceOnWebContents(wc: WebContents, url: string): Promise<void> {
    if (wc.isDestroyed()) return
    const { blocked, domain } = this.isUrlBlocked(url)
    if (!blocked) {
      await wc
        .executeJavaScript(`document.getElementById('__lucent_focus_wall__')?.remove()`)
        .catch(() => {})
      return
    }
    const remainSec = Math.max(0, Math.ceil(((this.state.endsAt ?? Date.now()) - Date.now()) / 1000))
    const mm = String(Math.floor(remainSec / 60)).padStart(2, '0')
    const ss = String(remainSec % 60).padStart(2, '0')
    await wc
      .executeJavaScript(`(() => {
        if (document.getElementById('__lucent_focus_wall__')) return;
        const wall = document.createElement('div');
        wall.id = '__lucent_focus_wall__';
        wall.style.cssText = 'position:fixed;inset:0;z-index:2147483645;background:radial-gradient(circle at 50% 20%,rgba(22,33,58,0.97),rgba(9,13,22,0.99));color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,PingFang SC,sans-serif;text-align:center;padding:32px;backdrop-filter:blur(24px);';
        wall.innerHTML = '<div style="font-size:44px;margin-bottom:14px;">🧘</div><div style="font-size:24px;font-weight:700;letter-spacing:-0.02em;margin-bottom:8px;">深度专注守护中</div><div style="color:#94a3b8;font-size:14px;max-width:420px;line-height:1.6;">当前已暂时屏蔽干扰网站 <b>${domain}</b> · 剩余专注时间 <b>${mm}:${ss}</b>。<br/>保持心流，完成后即可自动解锁。</div>';
        (document.body || document.documentElement).appendChild(wall);
      })()`)
      .catch(() => {})
  }

  private clearOverlaysOnAllTabs(onlyDomain?: string): void {
    for (const t of this.browser.getStateSnapshot().tabs) {
      if (onlyDomain && !t.url.toLowerCase().includes(onlyDomain)) continue
      const wc = this.browser.getTabWebContents(t.id)
      if (wc && !wc.isDestroyed()) {
        void wc
          .executeJavaScript(`document.getElementById('__lucent_focus_wall__')?.remove()`)
          .catch(() => {})
      }
    }
  }

  dispose(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
  }
}
