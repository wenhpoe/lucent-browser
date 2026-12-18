import { existsSync, lstatSync, mkdirSync, realpathSync, statfsSync, statSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, normalize, parse, relative, sep, win32 } from 'node:path'
import { homedir } from 'node:os'
import type { FileLocation, FilePurpose } from '@shared/ai-files'

export interface Volume {
  root: string
  bus: string
  device: string
  volume: string
  system: boolean
  internal: boolean
  dev: number
  boundary?: string
}

export interface Location extends FileLocation {
  volume: Volume
}

const names = { screenshots: 'Screenshots', downloads: 'Downloads', exports: 'Exports', software: 'Software' }
const invalid = /[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g
const reserved = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i

export function filename(input: string): string {
  const name = win32.basename(input).replace(invalid, '_').trim().replace(/[. ]+$/, '')
  if (!name || reserved.test(name)) return 'download'
  const suffix = extname(name).slice(0, 16)
  return name.length > 140 ? name.slice(0, 140 - suffix.length) + suffix : name
}

export function permittedVolumes(volumes: Volume[]): Volume[] {
  const blocked = volumes.filter(v => /^e:/i.test(v.root) || !v.internal)
  const rank = (v: Volume) => v.system ? 2 : /^d:/i.test(v.root) ? 0 : 1
  return volumes.filter(v => v.internal && v.device && v.volume && !blocked.some(b =>
    b.device === v.device || b.volume === v.volume))
    .sort((a, b) => rank(a) - rank(b) || a.root.localeCompare(b.root))
}

export function checkPath(path: string, volumes: Volume[]): Volume {
  if (!isAbsolute(path) || /^([eE]:|[\\/]{2})/.test(path) || path.length > 900 ||
      /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(path)) throw Error('PATH_DENIED')
  const { root } = parse(path)
  const parts = path.slice(root.length).split(/[\\/]/)
  if (parts.some(s => s && (reserved.test(s) || /[. ]$|[:<>"|?*]/.test(s)))) throw Error('PATH_DENIED')
  const volume = volumes.find(v => v.root.toLowerCase() === root.toLowerCase())
  if (!volume || !volume.internal || /^e:/i.test(volume.root)) throw Error('NO_SAFE_VOLUME')
  if (volume.boundary) {
    const fromRoot = relative(volume.boundary, path)
    if (isAbsolute(fromRoot) || fromRoot === '..' || fromRoot.startsWith('..' + sep)) throw Error('PATH_DENIED')
  }
  if (process.platform === 'darwin' && !['/Users', '/private', '/private/var', '/private/var/folders'].includes(path) &&
      !path.startsWith('/Users/') && !path.startsWith('/private/var/folders/')) throw Error('PATH_DENIED')
  if (process.platform !== 'darwin' && statSync(root).dev !== volume.dev) throw Error('NO_SAFE_VOLUME')
  let cursor = root
  for (const part of parts.filter(Boolean)) {
    cursor = join(cursor, part)
    const st = lstatSync(cursor, { throwIfNoEntry: false })
    if (!st) break
    const ancestor = process.platform === 'darwin' && cursor === '/private'
    if (st.isSymbolicLink() || (!ancestor && st.dev !== volume.dev) ||
        normalize(realpathSync.native(cursor)).toLowerCase() !== cursor.toLowerCase()) throw Error('PATH_DENIED')
  }
  return volume
}

export function ensureDirectory(path: string, volumes: Volume[]): void {
  const v = checkPath(path, volumes)
  let cursor = v.root
  for (const part of relative(v.root, path).split(sep).filter(Boolean)) {
    cursor = join(cursor, part)
    if (!existsSync(cursor)) {
      try {
        mkdirSync(cursor, { mode: 0o700 })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
    const stat = lstatSync(cursor)
    if (!stat.isDirectory() || stat.isSymbolicLink() || stat.dev !== v.dev && cursor !== '/private') throw Error('PATH_DENIED')
  }
}

export function destination(v: Volume, purpose: FilePurpose, task: string): string {
  const base = v.system ? homedir() : v.root
  return join(base, 'AI-Workspace', names[purpose], filename(task))
}

export function remaining(v: Volume): number {
  const stat = statfsSync(v.root)
  const bytes = stat.bavail * stat.bsize
  if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error('SPACE_UNKNOWN')
  return Math.max(0, bytes - (v.system ? 2048 : 512) * 1024 ** 2)
}

export function safeFilename(path: string, suffix: string): string {
  const allowed = suffix === '.jpg' ? ['.jpeg', '.jpg'] : [suffix]
  if (!allowed.includes(extname(path).toLowerCase()) || basename(path) !== filename(basename(path)) ||
      /[\\/](?:startup|start menu|windows|program files(?: \(x86\))?|programdata|\.ssh|\.git|system32)[\\/]/i.test(path)) {
    throw Error('PATH_DENIED')
  }
  return join(dirname(path), basename(path))
}
