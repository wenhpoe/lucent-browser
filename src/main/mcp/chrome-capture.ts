import { nativeImage, type NativeImage, type WebContents } from 'electron'

export async function captureChrome(wc: WebContents): Promise<NativeImage> {
  const image = await wc.capturePage(undefined, { stayHidden: true, stayAwake: true })
  if (!image.isEmpty()) return image
  const debuggerApi = wc.debugger
  const attached = debuggerApi.isAttached()
  if (!attached) debuggerApi.attach('1.3')
  try {
    const result = await debuggerApi.sendCommand('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: false
    })
    const png = nativeImage.createFromBuffer(Buffer.from(result.data, 'base64'))
    if (png.isEmpty()) throw Error('产品界面截图为空')
    return png
  } finally {
    if (!attached && debuggerApi.isAttached()) debuggerApi.detach()
  }
}
