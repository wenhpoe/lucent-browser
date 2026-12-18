import { createHash } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, renameSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { SoftwarePlan } from '@shared/ai-files'
import { systemQuery, type FileStorage } from './storage'

// Only the official portable Windows distribution can be installed without a system installer.
const origin = 'https://download.blender.org'
export function distribution(source: string) {
  const url = new URL(source)
  const parts = /^\/release\/Blender(\d+\.\d+)\/blender-(\d+\.\d+\.\d+)-windows-x64\.(zip|msi)$/.exec(url.pathname)
  if (url.origin !== origin || url.username || url.password || !parts || !parts[2].startsWith(parts[1] + '.')) {
    throw Error('PACKAGE_UNTRUSTED')
  }
  const version = parts[2]
  const manifest = new URL('blender-' + version + '.sha256', url).href
  return { version, manifest, name: basename(url.pathname), portable: parts[3] === 'zip' }
}

export function trustedInstallGoal(goal: string) {
  return /^(?:请|请你|帮我|请帮我|给我|麻烦)?\s*(?:下载并?|下载并自动|自动)?安装\s*blender(?:\s*便携版)?[。！!\s]*$/i.test(goal.trim()) ||
    /^(?:please )?(?:download and )?install blender[.!]?$/i.test(goal.trim())
}

async function sha256(path: string) {
  const hash = createHash('sha256')
  for await (const data of createReadStream(path, { signal: AbortSignal.timeout(120_000) })) hash.update(data)
  return hash.digest('hex')
}

export async function checkPackage(path: string, spec: ReturnType<typeof distribution>) {
  const response = await fetch(spec.manifest, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok || !response.body) throw Error('MANIFEST_UNAVAILABLE')
  const reader = response.body.getReader()
  let text = ''
  try {
    while (text.length <= 65536) {
      const chunk = await reader.read()
      if (chunk.done) break
      text += Buffer.from(chunk.value).toString('utf8')
    }
  } finally {
    await reader.cancel()
  }
  if (text.length > 65536) throw Error('MANIFEST_INVALID')
  const match = text.split(/\r?\n/).map(line => line.trim().split(/\s+\*?/)).find(row => row[1] === spec.name)
  if (!match || !/^[a-f0-9]{64}$/i.test(match[0]) || await sha256(path) !== match[0].toLowerCase()) {
    throw Error('PACKAGE_UNTRUSTED')
  }
  return match[0].toLowerCase()
}

const signature = [
  '$f = Get-Item -LiteralPath $env:LUCENT_PROGRAM',
  '$s = Get-AuthenticodeSignature -LiteralPath $f.FullName',
  'if ($s.Status -ne "Valid") { throw "untrusted" }',
  '$publisher = $s.SignerCertificate.GetNameInfo("SimpleName", $false)',
  '[pscustomobject]@{ publisher = $publisher; product = $f.VersionInfo.ProductName;',
  '  version = $f.VersionInfo.ProductVersion } | ConvertTo-Json -Compress'
].join('\n')

export async function verifyProgram(storage: FileStorage, directory: string, version?: string): Promise<SoftwarePlan> {
  const exe = join(directory, 'blender.exe')
  storage.validate(exe)
  if (!lstatSync(exe).isFile()) throw Error('VERIFY_PENDING')
  const meta = JSON.parse(await systemQuery(signature, { LUCENT_PROGRAM: exe }))
  const actual = /^(\d+\.\d+\.\d+)(?:\D|$)/.exec(meta.version)?.[1]
  if (!actual || version && actual !== version || !/^(Stichting )?Blender Foundation$/i.test(meta.publisher) ||
      !/^Blender$/i.test(meta.product)) throw Error('VERIFY_PENDING')
  storage.validate(exe)
  return { name: 'Blender', directory, version: actual, publisher: meta.publisher, source: origin, platform: 'Windows x64' }
}

const registry = [
  '$roots = @("HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*",',
  '  "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*")',
  '$paths = @(Get-ItemProperty -Path $roots -ErrorAction SilentlyContinue |',
  '  Where-Object { $_.DisplayName -match "^Blender( |$)" } | ForEach-Object { [string]$_.InstallLocation })',
  'ConvertTo-Json -InputObject $paths -Compress'
].join('\n')

export async function findBlender(storage: FileStorage) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('INSTALL_UNSUPPORTED')
  const paths: string[] = JSON.parse(await systemQuery(registry))
  const managed = storage.choices('software', 'Blender').map(v => v.directory).filter(path => existsSync(path))
  const locations = new Set([...managed, ...paths.filter(Boolean)])
  if (locations.size > 1 || paths.some(p => !p)) throw Error('MULTIPLE_INSTALLATIONS')
  if (!locations.size) return null
  return verifyProgram(storage, Array.from(locations)[0])
}

// The archive stays locked from digest verification to the last extracted byte.
const unpack = [
  'Add-Type -AssemblyName System.IO.Compression',
  '$stream = [IO.File]::Open($env:LUCENT_PACKAGE, "Open", "Read", "Read")',
  'try {',
  '  $sum = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash',
  '  if ($sum -ne $env:LUCENT_DIGEST) { throw "changed package" }',
  '  $stream.Position = 0',
  '  $zip = [IO.Compression.ZipArchive]::new($stream, "Read")',
  '  $root = $env:LUCENT_STAGE + "\\"',
  '  $total = 0L',
  '  foreach ($entry in $zip.Entries) {',
  '    $total += $entry.Length',
  '    if ($total -gt 8GB) { throw "too large" }',
  '    $name = $entry.FullName.Replace("\\", "/")',
  '    if (!$name.StartsWith($env:LUCENT_PREFIX)) { throw "unexpected layout" }',
  '    $relative = $name.Substring($env:LUCENT_PREFIX.Length)',
  '    if (!$relative -or $relative.EndsWith("/")) { continue }',
  '    if ($relative -match "[:]|(^|/)[.][.]?(/|$)|[. ](/|$)") { throw "unsafe path" }',
  '    $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root,$relative))',
  '    if (!$path.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)) { throw "unsafe entry" }',
  '    $dir = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))',
  '    while ($dir -and $dir.FullName.Length -ge $env:LUCENT_STAGE.Length) {',
  '      if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "redirected path" }',
  '      $dir = $dir.Parent',
  '    }',
  '    $output = [IO.File]::Open($path, "CreateNew", "Write", "None")',
  '    try { $inputFile = $entry.Open(); try { $inputFile.CopyTo($output) } finally { $inputFile.Dispose() } }',
  '    finally { $output.Dispose() }',
  '  }',
  '} finally { if ($zip) { $zip.Dispose() }; $stream.Dispose() }'
].join('\n')

export async function installBlender(storage: FileStorage, path: string, digest: string,
  plan: SoftwarePlan, id: string, assertCurrent: () => void, signal: AbortSignal) {
  const { directory, version } = plan
  const volume = storage.validate(directory)
  storage.validate(path)
  if (existsSync(directory)) throw Error('TARGET_EXISTS')
  const release = storage.reserve(volume, 8 * 1024 ** 3)
  const stage = join(dirname(directory), '.install-' + id)
  try {
    storage.ensure(dirname(directory))
    storage.validate(stage)
    mkdirSync(stage, { mode: 0o700 })
    await systemQuery(unpack, { LUCENT_PACKAGE: path, LUCENT_DIGEST: digest, LUCENT_STAGE: stage,
      LUCENT_PREFIX: 'blender-' + version + '-windows-x64/', TEMP: stage, TMP: stage }, 240000, signal)
    await verifyProgram(storage, stage, version)
    assertCurrent()
    storage.validate(directory)
    if (existsSync(directory)) throw Error('TARGET_EXISTS')
    renameSync(stage, directory)
    return await verifyProgram(storage, directory, version)
  } finally {
    release(0)
  }
}
