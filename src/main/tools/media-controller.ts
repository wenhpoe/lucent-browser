import { app, type WebContents } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { MediaTabPrefs } from '@shared/types'

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return ''
  }
}

export class MediaController {
  private filePath: string
  private siteSpeeds: Record<string, number>
  private tabVolumes = new Map<string, number>()

  constructor() {
    this.filePath = join(app.getPath('userData'), 'lucent-media-prefs.json')
    this.siteSpeeds = this.load()
  }

  private load(): Record<string, number> {
    try {
      if (!existsSync(this.filePath)) return {}
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'))
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
    } catch {
      return {}
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.siteSpeeds, null, 2), 'utf-8')
    } catch {
      // Ignore
    }
  }

  getPrefs(): MediaTabPrefs {
    return {
      volumes: Object.fromEntries(this.tabVolumes.entries()),
      siteSpeeds: { ...this.siteSpeeds }
    }
  }

  getTabVolume(tabId: string): number {
    return this.tabVolumes.get(tabId) ?? 100
  }

  getSiteSpeed(url: string): number {
    const domain = extractDomain(url)
    return domain ? (this.siteSpeeds[domain] ?? 1) : 1
  }

  /**
   * Applies per-tab 0%..300% volume gain directly onto all <video>/<audio> tags using
   * Web Audio API GainNode (with graceful fallback to HTMLMediaElement.volume <= 1).
   */
  async setTabVolume(tabId: string, wc: WebContents, volumePercent: number): Promise<number> {
    const clamped = Math.max(0, Math.min(300, Math.round(volumePercent)))
    this.tabVolumes.set(tabId, clamped)
    if (wc.isDestroyed()) return clamped

    const gainVal = clamped / 100
    await wc
      .executeJavaScript(`(() => {
        const gainVal = ${gainVal};
        window.__lucentMediaGainVal = gainVal;
        const applyTo = (el) => {
          try {
            if (gainVal <= 1) {
              el.volume = gainVal;
              if (el.__lucentGainNode) el.__lucentGainNode.gain.value = 1;
              return;
            }
            el.volume = 1;
            if (!el.__lucentGainNode) {
              const Ctx = window.AudioContext || window.webkitAudioContext;
              if (!Ctx) return;
              const ctx = window.__lucentAudioCtx || (window.__lucentAudioCtx = new Ctx());
              if (ctx.state === 'suspended') ctx.resume().catch(() => {});
              const src = ctx.createMediaElementSource(el);
              const gain = ctx.createGain();
              src.connect(gain);
              gain.connect(ctx.destination);
              el.__lucentGainNode = gain;
            }
            el.__lucentGainNode.gain.value = gainVal;
          } catch {
            el.volume = Math.min(1, gainVal);
          }
        };
        document.querySelectorAll('video, audio').forEach(applyTo);
      })()`)
      .catch(() => {})
    return clamped
  }

  /**
   * Sets & persists preferred playback speed (0.5x..3.0x) for the current website domain.
   */
  async setSiteSpeed(wc: WebContents, url: string, speed: number): Promise<number> {
    const clamped = Math.max(0.5, Math.min(3, Math.round(speed * 100) / 100))
    const domain = extractDomain(url)
    if (domain) {
      if (Math.abs(clamped - 1) < 0.01) {
        delete this.siteSpeeds[domain]
      } else {
        this.siteSpeeds[domain] = clamped
      }
      this.save()
    }
    await this.applySavedSpeedToWebContents(wc, url)
    return clamped
  }

  async applySavedSpeedToWebContents(wc: WebContents, url: string): Promise<void> {
    if (wc.isDestroyed() || !/^https?:\/\//i.test(url)) return
    const speed = this.getSiteSpeed(url)
    if (Math.abs(speed - 1) < 0.01) return
    await wc
      .executeJavaScript(`(() => {
        const rate = ${speed};
        window.__lucentPreferredRate = rate;
        const apply = () => {
          document.querySelectorAll('video, audio').forEach((m) => {
            if (Math.abs(m.playbackRate - rate) > 0.01) {
              m.playbackRate = rate;
            }
          });
        };
        apply();
        if (!window.__lucentRateHooked) {
          window.__lucentRateHooked = true;
          document.addEventListener('play', (e) => {
            const t = e.target;
            if (t && typeof t.playbackRate === 'number' && window.__lucentPreferredRate) {
              t.playbackRate = window.__lucentPreferredRate;
            }
          }, true);
        }
      })()`)
      .catch(() => {})
  }

  // ==================== Read Aloud TTS Paragraph Extractor & Synchronized Highlighter ====================
  async extractTtsBlocks(wc: WebContents): Promise<Array<{ id: number; text: string }>> {
    if (wc.isDestroyed()) return []
    return (await wc
      .executeJavaScript(`(() => {
        if (!document.getElementById('lucent-tts-style')) {
          const st = document.createElement('style');
          st.id = 'lucent-tts-style';
          st.textContent = '.lucent-tts-speaking{background:rgba(56,189,248,0.22) !important;outline:2px solid rgba(56,189,248,0.65) !important;border-radius:8px !important;transition:background 0.2s ease !important;}';
          (document.head || document.documentElement).appendChild(st);
        }
        document.querySelectorAll('[data-lucent-tts-id]').forEach((el) => {
          el.removeAttribute('data-lucent-tts-id');
          el.classList.remove('lucent-tts-speaking');
        });
        const root = document.querySelector('article, main, [role="main"]') || document.body;
        const nodes = Array.from(root.querySelectorAll('h1,h2,h3,p,li,blockquote'));
        const out = [];
        let seq = 1;
        for (const el of nodes) {
          if (out.length >= 120) break;
          if (el.closest('nav,footer,script,style,pre,code,#__lucent_agent_hud__')) continue;
          const txt = (el.innerText || '').replace(/\\s+/g, ' ').trim();
          if (txt.length < 6 || txt.length > 1200) continue;
          el.setAttribute('data-lucent-tts-id', String(seq));
          out.push({ id: seq, text: txt });
          seq++;
        }
        return out;
      })()`)
      .catch(() => [])) as Array<{ id: number; text: string }>
  }

  async highlightTtsBlock(wc: WebContents, blockId: number | null): Promise<void> {
    if (wc.isDestroyed()) return
    await wc
      .executeJavaScript(`(() => {
        document.querySelectorAll('.lucent-tts-speaking').forEach((n) => n.classList.remove('lucent-tts-speaking'));
        const id = ${blockId === null ? 'null' : blockId};
        if (id !== null) {
          const el = document.querySelector('[data-lucent-tts-id="' + id + '"]');
          if (el) {
            el.classList.add('lucent-tts-speaking');
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      })()`)
      .catch(() => {})
  }
}
