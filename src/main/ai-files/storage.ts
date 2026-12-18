import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, readFileSync, statSync } from 'node:fs'
import { persistOrThrow } from '@main/storage/atomic-json-store'
import { homedir } from 'node:os'
import { join, parse } from 'node:path'
import { promisify } from 'node:util'
import type { FileLocation, FilePurpose } from '@shared/ai-files'
import { checkPath, destination, ensureDirectory, permittedVolumes, remaining, type Volume, type Location } from './paths'

const execute = promisify(execFile)

export async function systemQuery(script: string, env: Record<string, string> = {}, timeout = 15000, signal?: AbortSignal) {
  const path = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const { stdout } = await execute(path, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; " + script], {
    windowsHide: true, timeout, signal, maxBuffer: 128 * 1024, env: { ...process.env, ...env }
  })
  return stdout.trim()
}

const query = [
  '$disks = @(Get-Disk)',
  '$physical = @(Get-CimInstance Win32_DiskDrive)',
  '$rows = foreach ($p in Get-Partition) {',
  '  if (!$p.DriveLetter -or $p.DriveLetter -notmatch "^[A-Z]$") { continue }',
  '  $d = $disks | Where-Object Number -eq $p.DiskNumber | Select-Object -First 1',
  '  $id = ($physical | Where-Object Index -eq $p.DiskNumber | Select-Object -First 1).PNPDeviceID',
  '  $guid = @($p.AccessPaths | Where-Object { $_ -match "Volume{" })[0]',
  '  $ok = $false',
  '  if ($p.DriveLetter -ne "E" -and $id -and $guid -and $d.UniqueId -and',
  '      !$d.IsReadOnly -and !$d.IsOffline -and !$p.IsReadOnly -and',
  '      ([string]$d.BusType -in @("NVMe", "SATA", "ATA", "SAS", "RAID"))) {',
  '    $policy = Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_RemovalPolicy -ErrorAction SilentlyContinue',
  '    $v = Get-Volume -DriveLetter $p.DriveLetter -ErrorAction SilentlyContinue',
  '    $ok = $policy.Data -eq 1 -and $v.DriveType -eq "Fixed" -and $v.HealthStatus -eq "Healthy"',
  '  }',
  '  [pscustomobject]@{ letter=[string]$p.DriveLetter; device=$d.UniqueId; volume=$guid; bus=[string]$d.BusType; internal=$ok }',
  '}',
  'ConvertTo-Json -InputObject @($rows) -Compress'
].join('\n')

function digest(value: string) {
  return value && createHash('sha256').update(value.trim().toLowerCase()).digest('hex')
}

export async function scanVolumes(): Promise<Volume[]> {
  if (process.platform !== 'win32') {
    if (process.platform !== 'darwin') throw Error('NO_SAFE_VOLUME')
    const root = parse(homedir()).root
    const { stdout } = await execute('/usr/sbin/diskutil', ['info', '-plist', '/System/Volumes/Data'], { timeout: 5000 })
    if (!/<key>Internal<\/key>\s*<true\s*\/>/.test(stdout) ||
        statSync(homedir()).dev !== statSync('/System/Volumes/Data').dev) throw Error('NO_SAFE_VOLUME')
    return [{ root, device: root, volume: root, internal: true, system: true, bus: '本机', dev: statSync(homedir()).dev }]
  }
  const rows: Array<{ letter: string; device: string; volume: string; bus: string; internal: boolean }> =
    JSON.parse(await systemQuery(query))
  const data: Volume[] = rows.filter(row => /^[A-Z]$/.test(row.letter)).map(row => ({
    root: row.letter + ':\\', device: digest(row.device || ''), volume: digest(row.volume || ''),
    internal: row.internal === true, system: row.letter + ':' === process.env.SystemDrive,
    bus: row.bus, dev: -1
  }))
  return data
}

export function publicLocation({ directory, available, bus }: Location): FileLocation {
  return { directory, available, bus }
}

export class FileStorage {
  private volumes: Volume[] = []
  private excluded = new Set<string>()
  private expires = 0
  private pending?: Promise<void>
  private held = new Map<string, number>()

  constructor(private probe = scanVolumes, private readonly isolatedRoot?: string,
    private readonly exclusionsPath?: string) {}

  private rememberWorkDisk(rows: Volume[]) {
    const block = this.exclusionsPath
    const workDisks = rows.filter(v => /^e:/i.test(v.root) && v.device)
    if (block) {
      this.validate(block)
      let history: unknown
      try {
        history = JSON.parse(readFileSync(block, 'utf8'))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        history = []
      }
      if (!Array.isArray(history) || !history.every(id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id))) {
        throw Error('INVALID_DISK_EXCLUSIONS')
      }
      for (const id of history) this.excluded.add(id)
      this.volumes = this.volumes.filter(v => !this.excluded.has(v.device) && !this.excluded.has(v.volume))
      this.validate(block)
    }
    const count = this.excluded.size
    for (const v of workDisks) {
      this.excluded.add(v.device)
      if (v.volume) this.excluded.add(v.volume)
    }
    if (block && this.excluded.size > count) {
      this.validate(block + '.bak')
      persistOrThrow(block, [...this.excluded])
    }
  }

  async prepare(force = false): Promise<void> {
    if (this.pending) return this.pending
    if (!force && this.expires > Date.now()) return
    this.pending = this.probe().then(rows => {
      this.volumes = permittedVolumes(rows).filter(v => !this.excluded.has(v.device) && !this.excluded.has(v.volume))
        .map(v => v.dev < 0 ? { ...v, dev: statSync(v.root).dev } : v)
      this.rememberWorkDisk(rows)
      if (!this.volumes.length) throw Error('NO_SAFE_VOLUME')
      this.expires = Date.now() + 60_000
    }).catch(() => {
      this.volumes = []
      this.expires = 0
      throw Error('NO_SAFE_VOLUME')
    }).finally(() => { this.pending = undefined })
    return this.pending
  }

  validate(path: string): Volume {
    return checkPath(path, this.volumes)
  }

  ensure(path: string): void {
    ensureDirectory(path, this.volumes)
  }

  free(v: Volume): number {
    return remaining(v) - (this.held.get(v.volume) ?? 0)
  }

  reserve(v: Volume, bytes: number) {
    let reserved = 0
    const adjust = (next: number) => {
      if (!Number.isSafeInteger(next) || next < 0) throw Error('INVALID_SIZE')
      if (next > 0 && next > this.free(v) + reserved) throw Error('SPACE_INSUFFICIENT')
      const value = (this.held.get(v.volume) ?? 0) + next - reserved
      if (value) this.held.set(v.volume, value)
      else this.held.delete(v.volume)
      reserved = next
    }
    adjust(bytes)
    return adjust
  }

  choices(purpose: FilePurpose, task: string, bytes = 0): Location[] {
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error('INVALID_SIZE')
    const valid: Location[] = []
    for (const volume of this.volumes) {
      try {
        const folder = purpose === 'software' ? task : 'Task-' + digest(task).slice(0, 12)
        const directory = this.isolatedRoot ? join(this.isolatedRoot, purpose, folder)
          : destination(volume, purpose, folder)
        if (this.validate(directory) !== volume) continue
        const available = this.free(volume)
        if (available >= bytes) valid.push({ volume, directory, available, bus: volume.bus })
      } catch {
        // A detached or redirected volume is ineligible. Never probe it with a test file.
        continue
      }
    }
    if (!valid.length) throw Error('NO_SAFE_VOLUME')
    return valid
  }

  allocate(purpose: FilePurpose, task: string, bytes: number): Location {
    for (const candidate of this.choices(purpose, task, bytes)) {
      try {
        this.ensure(candidate.directory)
        accessSync(candidate.directory, constants.W_OK)
        return candidate
      } catch {
        continue
      }
    }
    throw Error('NO_SAFE_VOLUME')
  }
}
