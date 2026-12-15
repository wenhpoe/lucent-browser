import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export type PersistResult = { ok: true; path: string } | { ok: false; path: string; error: Error }
type Listener = (result: Extract<PersistResult, { ok: false }>) => void
interface Pending {
  data: unknown
  revision: number
  running: boolean
  timer?: NodeJS.Timeout
  resolve: (result: PersistResult) => void
  promise: Promise<PersistResult>
}
const pending = new Map<string, Pending>()
const listeners = new Set<Listener>()

export function onPersistenceFailure(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function reportFailure(path: string, cause: unknown): PersistResult {
  const error = cause instanceof Error ? cause : new Error(String(cause))
  const result = { ok: false as const, path, error }
  for (const listener of listeners) listener(result)
  return result
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT'
}

// A transient read error must never turn an empty fallback into the next durable state.
const readOnly = new Set<string>()

export function readJson<T>(path: string, fallback: T, valid?: (data: T) => boolean): T {
  let blocked = false
  for (const file of [path, path + '.bak']) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8')) as T
      if (valid && !valid(data)) throw new SyntaxError('Invalid JSON structure')
      if (!blocked) {
        readOnly.delete(path)
        if (file !== path) writeJsonSync(path, data)
      }
      return data
    } catch (error) {
      if (missing(error)) continue
      reportFailure(file, error)
      if (!(error instanceof SyntaxError)) {
        readOnly.add(path)
        blocked = true
        continue
      }
      try {
        renameSync(file, file + '.corrupt.' + Date.now())
      } catch (failure) {
        readOnly.add(path)
        blocked = true
        reportFailure(file, failure)
      }
    }
  }
  return fallback
}

function cleanup(tmp: string): void {
  for (const file of [tmp, tmp + '.bak']) {
    try {
      rmSync(file, { force: true })
    } catch (error) {
      reportFailure(file, error)
    }
  }
}

function commit(path: string, tmp: string, backup: boolean): PersistResult {
  if (backup) renameSync(tmp + '.bak', path + '.bak')
  renameSync(tmp, path)
  return { ok: true, path }
}

export function writeJsonSync(path: string, data: unknown): PersistResult {
  if (readOnly.has(path)) return reportFailure(path, new Error('文件读取失败，重新加载成功前禁止写入'))
  const job = pending.get(path)
  if (job) clearTimeout(job.timer)
  pending.delete(path)
  const tmp = path + '.' + randomUUID() + '.tmp'
  let result: PersistResult
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flush: true })
    let backup = true
    try {
      copyFileSync(path, tmp + '.bak')
    } catch (error) {
      if (!missing(error)) throw error
      backup = false
    }
    result = commit(path, tmp, backup)
  } catch (error) {
    result = reportFailure(path, error)
  } finally {
    cleanup(tmp)
  }
  job?.resolve(result)
  return result
}

export function persistOrThrow(path: string, data: unknown): void {
  const result = writeJsonSync(path, data)
  if (!result.ok) throw result.error
}

async function drain(path: string, job: Pending): Promise<void> {
  job.running = true
  while (pending.get(path) === job) {
    const revision = job.revision
    const tmp = path + '.' + randomUUID() + '.tmp'
    let result: PersistResult
    try {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(tmp, JSON.stringify(job.data), { mode: 0o600, flush: true })
      let backup = true
      try {
        await copyFile(path, tmp + '.bak')
      } catch (error) {
        if (!missing(error)) throw error
        backup = false
      }
      // No await between generation check and rename. A synchronous exit flush wins.
      if (pending.get(path) !== job || job.revision !== revision) continue
      if (readOnly.has(path)) throw new Error('文件读取失败，保护原文件')
      result = commit(path, tmp, backup)
    } catch (error) {
      if (pending.get(path) !== job || job.revision !== revision) continue
      result = reportFailure(path, error)
    } finally {
      cleanup(tmp)
    }
    pending.delete(path)
    job.resolve(result)
  }
}

export function queueJson(path: string, data: unknown, delay = 80): Promise<PersistResult> {
  if (readOnly.has(path)) return Promise.resolve(reportFailure(path, new Error('文件读取失败，重新加载成功前禁止写入')))
  let job = pending.get(path)
  if (!job) {
    let resolve!: Pending['resolve']
    const promise = new Promise<PersistResult>((done) => { resolve = done })
    job = { data, running: false, revision: 0, promise, resolve }
    pending.set(path, job)
  }
  job.data = data
  job.revision++
  if (!job.running) {
    clearTimeout(job.timer)
    job.timer = setTimeout(drain, delay, path, job)
  }
  return job.promise
}

export function flushAllSync(): PersistResult[] {
  return Array.from(pending, ([path, job]) => writeJsonSync(path, job.data))
}
