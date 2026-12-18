import { app } from 'electron'
import { strict as assert } from 'node:assert'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, parse, relative } from 'node:path'
import { statSync } from 'node:fs'
import { FileStorage, scanVolumes } from '@main/ai-files/storage'
import { setTimeout as wait } from 'node:timers/promises'
import type { WindowRegistry } from '@main/window/window-registry'
import type { BrowserManager } from '@main/window/browser-manager'
import type { DownloadItemInfo } from '@shared/types'
import type { FileStage } from '@shared/ai-files'
import { LucentAgentRuntime } from './agent-runtime'
import { operation, type Context } from '@main/ai-files/operations'
import { captureChrome } from './chrome-capture'

// Hosted runners use virtual disks without physical removal policies. Scope their
// volume fixture to the new verification directory. Desktop runs still probe hardware.
export function verificationStorage(directory: string) {
  if (process.env.LUCENT_MCP_VERIFY !== '1' || directory !== app.getPath('temp')) throw Error('PATH_DENIED')
  const probe = async () => {
    if (app.isPackaged || process.env.GITHUB_ACTIONS !== 'true') return scanVolumes()
    return [{
      root: parse(directory).root, boundary: directory, dev: statSync(directory).dev,
      device: 'isolated-runner', volume: 'isolated-volume', bus: '虚拟测试卷', system: true, internal: true
    }]
  }
  return new FileStorage(probe, app.getPath('userData'))
}

function reviewer(owner: BrowserManager, output?: string) {
  const chrome = owner.chromeView.webContents
  const run = (code: string) => chrome.executeJavaScript(code, true)
  const ensure = async (code: string, label: string) => {
    for (let i = 0; i < 60; i++) {
      if (await run(code)) return
      await wait(100)
    }
    throw Error('AI files UI: ' + label)
  }
  const show = async (name: string, stage: FileStage['stage'], dark = false, narrow = false) => {
    owner.window.setContentSize(narrow ? 980 : 1280, narrow ? 720 : 800)
    owner.settings.save({ ...owner.settings.get(), theme: dark ? 'graphite' : 'alabaster' })
    owner.broadcastSettings()
    owner.setSidebar(true, narrow ? 330 : 396)
    await ensure(`document.documentElement.dataset.themeMode === '${dark ? 'dark' : 'light'}' &&
      document.querySelector('main [data-file-stage="${stage}"]') &&
      document.querySelector('aside [data-file-summary="${stage}"]')`, name)
    await wait(450)
    assert.ok(await run(`Array.from(document.querySelectorAll('[data-file-summary], [data-file-stage], .file-panel'))
      .every(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().right <= innerWidth + 1)`), name)
    if (output) {
      await mkdir(output, { recursive: true })
      const image = await captureChrome(chrome)
      assert.ok(!image.isEmpty())
      await writeFile(join(output, 'ai-files-' + name + '.png'), image.toPNG())
    }
  }
  const click = (label: string) => run(`Array.from(document.querySelectorAll('main [data-file-stage] button'))
    .find(b => b.textContent.includes('${label}')).click()`)
  return { show, run, ensure, click }
}

// Installation snapshots exercise the same IPC/state reducer without starting an installer.
async function reviewSoftware(owner: BrowserManager, item: DownloadItemInfo, review: ReturnType<typeof reviewer>) {
  const product = { name: 'Blender', version: '4.5.0', publisher: 'Blender Foundation',
    platform: 'Windows x64', directory: 'D:\\Software\\Blender', source: 'download.blender.org' }
  const put = (state: FileStage) => owner.tasks.putFile(item.taskId!, {
    id: 'verification-install', updatedAt: Date.now() + 10, title: '下载安装 Blender', downloadId: item.id, ...state
  })
  const task = owner.tasks.get(item.taskId!)!
  const ctx: Context = { browser: owner, taskId: task.id, spaceId: task.spaceId, tabId: task.tabId,
    source: 'mcp', valid: () => true }
  const op = operation(ctx, '下载安装 Blender', 'verification-install')
  let allowed = 0
  const prompt = () => {
    owner.files.hold(op, ['allow', 'reject'], async () => {
      allowed++
      put({ stage: 'installing', product, bytes: item.receivedBytes })
    })
    put({ stage: 'permit', product, bytes: item.receivedBytes })
  }
  prompt()
  await review.show('install-permission', 'permit')
  await review.click('拒绝')
  await review.ensure(`document.querySelector('main [data-file-stage="cancelled"]')`, 'denial')
  assert.equal(allowed, 0)
  prompt()
  await review.ensure(`document.querySelector('main [data-file-stage="permit"]')`, 'new permission')
  await review.click('允许本次安装')
  await review.ensure(`document.querySelector('main [data-file-stage="installing"]')`, 'approval')
  assert.equal(allowed, 1)
  put({ stage: 'takeover', controlled: false, directory: product.directory, reason: '安装程序请你确认管理员权限，请在系统窗口中处理。' })
  await review.show('human-handoff', 'takeover', true)
  await review.show('narrow-handoff', 'takeover', true, true)
  await review.click('接管页面')
  await review.ensure(`document.querySelector('main [data-file-stage]')?.innerText.includes('交还给 Agent')`, 'takeover')
  await review.click('交还给 Agent')
  await review.ensure(`document.querySelector('main [data-file-stage="interrupted"]')`, 'handback')
  put({ stage: 'verified', product, bytes: item.receivedBytes, existing: false })
  await review.show('install-verified', 'verified')
}

export async function verifyFiles(registry: WindowRegistry, url: string, output?: string) {
  if (process.env.LUCENT_MCP_VERIFY !== '1') throw Error('Isolated verification required')
  const owner = registry.normalWindows()[0]
  const runtime = new LucentAgentRuntime(registry)
  const review = reviewer(owner, output)
  const prior = owner.settings.get()
  owner.settings.save({ ...prior, browser: { ...prior.browser, askBeforeDownload: true } })
  const space = await runtime.executeTool('lucent_use_or_create_task_space', { name: '文件验证', url })
  const { tabId, spaceId } = space
  assert.ok(tabId && spaceId, space.summary)
  const downloads = owner.createTab('lucent://downloads', true)
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await runtime.executeTool('lucent_' + name, { tabId, ...args })
    assert.ok(!result.isError, result.summary)
    return result.data as { operationId: string; savePath: string; savedCsvPath: string; filePath: string; completed: DownloadItemInfo }
  }
  try {
    await review.run(`document.querySelector('button[aria-label^="AI 任务"]').click()`)
    const page = owner.getTabWebContents(tabId)
    assert.ok(page)
    await page.executeJavaScript(`document.body.insertAdjacentHTML('beforeend', '<a id="report" href="/export" download>导出文件</a>')`)
    await call('click', { target: '#report' })
    const clicked = await call('downloads', { waitForComplete: true })
    assert.equal(await readFile(clicked.completed.savePath, 'utf8'), 'Lucent file verification')
    const plan = await call('download', { url: url + 'export', preview: true })
    await review.show('silent-download', 'before')
    await review.click('开始下载')
    const { completed } = await call('downloads', { operationId: plan.operationId, waitForComplete: true })
    assert.notEqual(clicked.completed.savePath, completed.savePath)
    assert.equal(await readFile(completed.savePath, 'utf8'), 'Lucent file verification')
    assert.ok(!relative(app.getPath('userData'), completed.savePath).startsWith('..'))
    assert.equal(owner.settings.get().browser.askBeforeDownload, true)
    const blocked = await runtime.executeTool('lucent_screenshot', { tabId, savePath: 'E:\\工作资料\\截图\\首页.jpg' })
    assert.equal(blocked.isError, true)
    await review.show('blocked-external-disk', 'blocked')
    await review.click('改用安全位置')
    await review.ensure(`document.querySelector('main [data-file-stage="pictures"]')`, 'safe alternative')
    const shot = await call('screenshot', { save: true, filename: '下载页.png' })
    assert.equal((await readFile(shot.savePath)).readUInt32BE(), 0x89504e47)
    await review.show('screenshot-delivery', 'pictures')
    const { localAction } = await import('../ai-files/autopilot')
    const ctx = { browser: owner, tabId, spaceId, taskId: 'autopilot-export-check',
      valid: () => true, source: 'autopilot' as const }
    const fromAutopilot = await localAction(ctx, { action: 'screenshot', filename: '测试' }, '保存截图', new AbortController().signal)
    assert.ok(fromAutopilot && 'savePath' in fromAutopilot)
    assert.equal((await readFile(fromAutopilot.savePath)).readUInt16BE(), 0xffd8)
    owner.tasks.progress(ctx.taskId, 'done', '测试截图已保存')
    await reviewSoftware(owner, completed, review)
    await page.executeJavaScript(`document.body.insertAdjacentHTML('beforeend',
      '<table><tr><th>Name</th><th>Count</th></tr><tr><td>Alpha</td><td>3</td></tr></table>')`)
    const csv = await call('extract_table', { saveCsv: true, mode: 'table' })
    assert.match(await readFile(csv.savedCsvPath, 'utf8'), /Alpha/)
    const pdf = await call('save_page', { format: 'pdf' })
    assert.equal((await readFile(pdf.savePath)).subarray(0, 4).toString(), '%PDF')
    const archive = await call('save_page', { format: 'archive' })
    assert.match(await readFile(archive.filePath, 'utf8'), /<html/i)
    return true
  } finally {
    owner.closeTab(downloads)
    owner.setSidebar(false)
    owner.settings.save(prior)
    await runtime.executeTool('lucent_complete_task_space', { spaceId })
    runtime.disconnect()
  }
}
