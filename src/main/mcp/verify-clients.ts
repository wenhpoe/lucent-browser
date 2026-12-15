import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { strict as assert } from 'node:assert'
import type { McpServerStatus } from '@shared/types'
import { inspectJpeg } from './diagnostics'

function childEnv(home: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, APPDATA: home, XDG_CONFIG_HOME: home,
    USERPROFILE: home, ELECTRON_RUN_AS_NODE: '1' }
  for (const key of Object.keys(env)) if (key.startsWith('LUCENT_MCP_')) delete env[key]
  return env
}

interface Reply {
  id?: number
  method?: string
  result?: { isError?: boolean; tools?: unknown[]; protocolVersion?: string;
    content?: Array<{ text?: string; data?: string }>; capabilities?: { tools?: { listChanged?: boolean } } }
}

export async function verifyBridge(home: string, status: McpServerStatus, url: string, start: () => Promise<void>) {
  const child = spawn(process.execPath, [status.stdioBridgePath], {
    env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true
  })
  const lines = createInterface({ input: child.stdout })
  const stream = lines[Symbol.asyncIterator]()
  const timeout = setTimeout(() => child.kill(), 45000)
  const closed = once(child, 'close')
  let id = 0
  let changed = false
  const rpc = async (method: string, params = {}) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
    while (true) {
      const line = await stream.next()
      if (line.done) throw Error('stdio closed during ' + method)
      const reply = JSON.parse(line.value) as Reply
      if (reply.method === 'notifications/tools/list_changed') changed = true
      if (reply.id !== id) continue
      if (!reply.result || reply.result.isError) throw Error('stdio failed: ' + method + ' ' + reply.result?.content?.[0].text?.slice(0, 100))
      return reply.result
    }
  }
  const tool = (name: string, args = {}) => rpc('tools/call', { name: 'lucent_' + name, arguments: args })
  try {
    assert.equal((await rpc('initialize')).capabilities?.tools?.listChanged, true)
    assert.ok(((await rpc('tools/list')).tools?.length ?? 0) >= 32)
    await start()
    await new Promise(resolve => setTimeout(resolve, 850))
    assert.ok(((await rpc('tools/list')).tools?.length ?? 0) >= 32 && changed)
    const space = await tool('use_or_create_task_space', { name: 'stdio verify', url })
    const { spaceId, tabId } = JSON.parse(space.content![0].text!)
    try {
      await tool('snapshot', { tabId })
      await tool('fill', { target: '#u', value: 'Bridge' })
      await tool('click', { target: '#go' })
      await tool('wait_for', { text: 'Hi Bridge', timeoutMs: 3000 })
      const shot = await tool('screenshot', { tabId })
      const data = shot.content?.find(block => block.data)?.data
      assert.ok(data && inspectJpeg(Buffer.from(data, 'base64')), 'stdio image invalid')
    } finally {
      await tool('complete_task_space', { spaceId })
    }
  } finally {
    child.stdin.end()
    const [code] = await closed
    clearTimeout(timeout)
    assert.equal(code, 0, 'stdio exit')
  }
  return changed
}

export async function verifyCli(home: string, status: McpServerStatus, url: string) {
  const run = async (...args: string[]) => (await promisify(execFile)(process.execPath, [status.cliPath, ...args], {
    env: childEnv(home), timeout: 25000, windowsHide: true
  })).stdout
  const { spaceId, tabId } = JSON.parse(await run('open', url, 'CLI verify'))
  assert.ok(tabId && spaceId, 'CLI task')
  try {
    await run('fill', tabId, '#u', 'CLI')
    await run('click', tabId, '#go', '--native')
    const snap = await run('snapshot', tabId)
    assert.ok(snap.includes('Hi CLI'), 'CLI submit')
    const path = join(home, 'cli.jpg')
    const meta = JSON.parse(await run('screenshot', tabId, '--out', path))
    const bytes = await readFile(path)
    assert.ok(meta.path === path && meta.width && meta.height && meta.bytes === bytes.length)
    return inspectJpeg(bytes)
  } finally {
    await run('close-space', spaceId)
  }
}
