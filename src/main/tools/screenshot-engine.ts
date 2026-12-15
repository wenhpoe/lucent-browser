import { clipboard, dialog, nativeImage } from 'electron'
import { writeFileSync } from 'fs'
import type { BrowserManager } from '@main/window/browser-manager'

export interface CapturedScreenshotResult {
  mode: 'viewport' | 'fullpage'
  width: number
  height: number
  slices: Array<{ dataUrl: string; yOffset: number; sliceHeight: number; viewportHeight: number }>
  pageTitle: string
  pageUrl: string
}

export class ScreenshotEngine {
  constructor(private browser: BrowserManager) {}

  async capture(mode: 'viewport' | 'fullpage', tabId?: string): Promise<CapturedScreenshotResult> {
    const id = tabId || this.browser.getStateSnapshot().activeTabId
    if (!id) throw new Error('当前没有可截图的标签页。')
    const release = this.browser.activity.acquire(id)
    try {
      return await this.capturePage(mode, id)
    } finally {
      release()
    }
  }

  private async capturePage(mode: 'viewport' | 'fullpage', id: string): Promise<CapturedScreenshotResult> {
    const info = this.browser.getTabInfo(id)
    const wc = this.browser.getTabWebContents(id)
    if (!info || !wc || info.isInternal || wc.isDestroyed()) {
      throw new Error('请先打开一个真实网页再使用截屏工具。')
    }

    if (mode === 'viewport') {
      const img = await wc.capturePage()
      const sz = img.getSize()
      return {
        mode: 'viewport',
        width: sz.width,
        height: sz.height,
        slices: [
          {
            dataUrl: img.toDataURL(),
            yOffset: 0,
            sliceHeight: sz.height,
            viewportHeight: sz.height
          }
        ],
        pageTitle: info.title || '网页截图',
        pageUrl: info.url
      }
    }

    // Full-page auto-scrolling long screenshot (capped at 12 slices / ~12000px for crisp low-RAM stitch)
    const metrics = (await wc.executeJavaScript(`(() => {
      const prevY = window.scrollY;
      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 1280;
      const totalH = Math.min(
        Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0, vh),
        vh * 12
      );
      return { prevY, vh, vw, totalH };
    })()`)) as { prevY: number; vh: number; vw: number; totalH: number }

    const slices: CapturedScreenshotResult['slices'] = []
    const step = Math.max(200, metrics.vh)
    let y = 0
    let imgW = metrics.vw

    try {
      // Hide fixed headers after the very first slice so long screenshots don't repeat sticky navbars
      while (y < metrics.totalH && slices.length < 12) {
        if (wc.isDestroyed()) break
        await wc.executeJavaScript(`(() => {
          window.scrollTo({ top: ${y}, behavior: 'instant' });
          if (${y > 0 ? 'true' : 'false'}) {
            document.querySelectorAll('*').forEach((el) => {
              const st = window.getComputedStyle(el);
              if (st.position === 'fixed' || st.position === 'sticky') {
                const r = el.getBoundingClientRect();
                if (r.height < 140 && !el.id.startsWith('__lucent')) {
                  el.setAttribute('data-lucent-ss-hid', el.style.visibility || '');
                  el.style.visibility = 'hidden';
                }
              }
            });
          }
        })()`)
        await new Promise((r) => setTimeout(r, 170))
        const actualY = (await wc.executeJavaScript('window.scrollY')) as number
        const img = await wc.capturePage()
        const sz = img.getSize()
        imgW = sz.width
        const scale = sz.height / Math.max(1, metrics.vh)
        const remainingCss = Math.max(0, metrics.totalH - y)
        const expectedSliceCss = Math.min(metrics.vh, remainingCss)
        slices.push({
          dataUrl: img.toDataURL(),
          yOffset: Math.round(actualY * scale),
          sliceHeight: Math.round(expectedSliceCss * scale),
          viewportHeight: sz.height
        })
        if (actualY + metrics.vh >= metrics.totalH - 2) break
        y += step
      }
    } finally {
      if (!wc.isDestroyed()) {
        await wc
          .executeJavaScript(`(() => {
            document.querySelectorAll('[data-lucent-ss-hid]').forEach((el) => {
              el.style.visibility = el.getAttribute('data-lucent-ss-hid') || '';
              el.removeAttribute('data-lucent-ss-hid');
            });
            window.scrollTo({ top: ${metrics.prevY}, behavior: 'instant' });
          })()`)
          .catch(() => {})
      }
    }

    const totalPxH = slices.reduce((max, s) => Math.max(max, s.yOffset + s.viewportHeight), 0)
    return {
      mode: 'fullpage',
      width: imgW,
      height: totalPxH,
      slices,
      pageTitle: info.title || '整页长截图',
      pageUrl: info.url
    }
  }

  copyDataUrlToClipboard(dataUrl: string): boolean {
    try {
      const img = nativeImage.createFromDataURL(dataUrl)
      if (img.isEmpty()) return false
      clipboard.writeImage(img)
      this.browser.sendToast('截图已复制到系统剪贴板', 'success')
      return true
    } catch {
      return false
    }
  }

  async saveDataUrlToDisk(dataUrl: string, suggestedName?: string): Promise<{ saved: boolean; filePath?: string }> {
    const safe = (suggestedName || `lucent-screenshot-${Date.now()}`)
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 48)
    const res = await dialog.showSaveDialog(this.browser.window, {
      title: '保存截图',
      defaultPath: `${safe}.png`,
      filters: [{ name: 'PNG 图片', extensions: ['png'] }]
    })
    if (res.canceled || !res.filePath) return { saved: false }
    const img = nativeImage.createFromDataURL(dataUrl)
    writeFileSync(res.filePath, img.toPNG())
    this.browser.sendToast('截图已保存到本地', 'success')
    return { saved: true, filePath: res.filePath }
  }
}
