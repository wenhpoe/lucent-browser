import { nativeImage } from 'electron'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { McpDiagnostics, McpServerStatus } from '@shared/types'
import type { WindowRegistry } from '@main/window/window-registry'
import { LucentAgentRuntime } from './agent-runtime'

export function inspectJpeg(bytes: Buffer): boolean {
  if (bytes.length < 4 || bytes.readUInt16BE() !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false
  const image = nativeImage.createFromBuffer(bytes)
  const { width, height } = image.getSize()
  if (width < 160 || height < 80) return false
  const pixels = image.resize({ width: 100, height: 100 }).toBitmap()
  let light = 0
  let dark = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const luminance = pixels[i] + pixels[i + 1] + pixels[i + 2]
    if (luminance < 520) dark++
    if (luminance > 670) light++
  }
  return light > 50 && dark > 5
}

export async function runDiagnostics(registry: WindowRegistry, status: McpServerStatus, file: string): Promise<McpDiagnostics> {
  const labels = ['浏览器服务运行', '自动发现成功', '工具目录可读取', '后台任务空间与焦点', '网页交互与单次提交', '无 HUD 截图', '图片解码与像素']
  const checks = labels.map(label => ({ label, ok: false, error: '未执行' }))
  const runtime = new LucentAgentRuntime(registry, true)
  const fixture = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(`<body style="background:#fff"><h1 style="background:#173451;color:white">Lucent</h1>
      <form onsubmit="event.preventDefault();document.title=field.value+'-'+(++window.count)">
      <input id="field"><button id="submit">验证</button></form><script>window.count=0</script>`)
  })
  let step = 0
  function verify(condition: unknown): void {
    if (!condition) throw new Error(checks[step].label + '失败')
    checks[step] = { ...checks[step], ok: true, error: '' }
    step++
  }
  const owner = registry.normalWindows()[0]
  const initial = owner?.getStateSnapshot()
  const base = 'http://127.0.0.1:' + status.port
  let spaceId: string | undefined
  try {
    verify(status.running && (await fetch(base + '/health', { signal: AbortSignal.timeout(3000) })).ok)
    const connection = JSON.parse(await readFile(file, 'utf8'))
    verify(connection.mcpEndpoint === status.endpointUrl && connection.token === status.token && connection.pid === process.pid)
    const response = await fetch(base + '/api/tools', {
      headers: { Authorization: 'Bearer ' + connection.token }, signal: AbortSignal.timeout(3000)
    })
    verify(response.ok && (await response.json()).tools.length === status.availableToolCount)
    fixture.listen(0, '127.0.0.1')
    await once(fixture, 'listening')
    const address = fixture.address() as import('node:net').AddressInfo
    const space = await runtime.executeTool('lucent_use_or_create_task_space', {
      name: 'Lucent · 连接检测', url: 'http://127.0.0.1:' + address.port
    })
    spaceId = space.spaceId
    const tabId = space.tabId
    const current = owner.getStateSnapshot()
    verify(spaceId && tabId && initial.activeSpaceId === current.activeSpaceId && initial.activeTabId === current.activeTabId)
    const call = (name: string, args = {}) => runtime.executeTool('lucent_' + name, { tabId, ...args })
    const snapshot = await call('snapshot')
    const fill = await call('fill', { target: '#field', value: 'Lucent' })
    const click = await call('click', { target: '#submit' })
    const title = await owner.getTabWebContents(tabId!)?.executeJavaScript('document.title')
    verify(!snapshot.isError && !fill.isError && !click.isError && title === 'Lucent-1')
    const shot = await call('screenshot')
    const image = shot.content.find(block => block.type === 'image')
    verify(image && (shot.data as { viewport: { hudHidden: boolean } }).viewport.hudHidden)
    verify(image && inspectJpeg(Buffer.from(image.data, 'base64')))
  } catch (error) {
    checks[step].error = error instanceof Error ? error.message : '检测失败'
  } finally {
    if (spaceId && owner?.isAiTaskSpace(spaceId)) owner.closeSpace(spaceId)
    runtime.disconnect()
    fixture.closeAllConnections()
    fixture.close()
  }
  return { ok: checks.every(check => check.ok), checkedAt: Date.now(), checks }
}
