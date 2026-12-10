import { execFileSync } from 'child_process'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync
} from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const ROOT_PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
const VERSION = ROOT_PKG.version || '1.0.0'
const RELEASE_APP_DIR = join(ROOT, 'release', 'Lucent-Browser')
const BUILD_TMP_DIR = join(ROOT, 'release', '.installer-build')
const OUTPUT_EXE = join(ROOT, 'release', `Lucent-Browser-Setup-${VERSION}.exe`)

const CSC_PATH = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
const STUB_CS = join(ROOT, 'scripts', 'installer-stub.cs')
const STUB_MANIFEST = join(ROOT, 'scripts', 'installer-stub.manifest')
const ICON_ICO = join(ROOT, 'assets', 'icons', 'lucent.ico')

if (!existsSync(join(RELEASE_APP_DIR, 'Lucent.exe'))) {
  throw new Error('Release bundle missing. Run "pnpm run package:exe" first.')
}
if (!existsSync(CSC_PATH)) {
  throw new Error(`.NET Framework C# compiler not found at ${CSC_PATH}`)
}

mkdirSync(BUILD_TMP_DIR, { recursive: true })
const stubExe = join(BUILD_TMP_DIR, 'lucent-stub.exe')
const payloadZip = join(BUILD_TMP_DIR, 'payload.zip')

// 1. Compile ~40KB Zero-Dependency Native Windows Bootstrapper (.NET 4.x built into all Win10/11 PCs)
console.log('[build-installer] Compiling native Obsidian-Glass bootstrapper stub...')
const cscArgs = [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  `/out:${stubExe}`,
  `/win32manifest:${STUB_MANIFEST}`,
  '/r:System.dll',
  '/r:System.Drawing.dll',
  '/r:System.Windows.Forms.dll',
  '/r:System.IO.Compression.dll',
  '/r:System.IO.Compression.FileSystem.dll'
]
if (existsSync(ICON_ICO)) {
  cscArgs.push(`/win32icon:${ICON_ICO}`)
}
cscArgs.push(STUB_CS)
execFileSync(CSC_PATH, cscArgs, { stdio: 'inherit' })
console.log(
  `[build-installer] Compiled stub: ${(statSync(stubExe).size / 1024).toFixed(1)} KB`
)

// 2. Compress pure Lucent-Browser payload (ZERO user profile data!) into fast-extracting ZIP
if (existsSync(payloadZip)) rmSync(payloadZip, { force: true })
console.log('[build-installer] Compressing clean Lucent-Browser payload...')
try {
  execFileSync('7z', ['a', '-tzip', '-mx=6', '-mmt=on', payloadZip, '.'], {
    cwd: RELEASE_APP_DIR,
    stdio: 'inherit'
  })
} catch {
  console.log('[build-installer] Falling back to PowerShell Compress-Archive...')
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path "${join(RELEASE_APP_DIR, '*')}" -DestinationPath "${payloadZip}" -CompressionLevel Optimal -Force`
    ],
    { stdio: 'inherit' }
  )
}

const stubSize = statSync(stubExe).size
const payloadSize = statSync(payloadZip).size
console.log(
  `[build-installer] Payload compressed: ${(payloadSize / (1024 * 1024)).toFixed(2)} MB`
)

// 3. Assemble final single-file self-extracting Lucent-Browser-Setup-1.0.0.exe:
//    [stub.exe] + [payload.zip] + [footer: 8B offset + 8B length + 8B MAGIC "LUCENTFX"]
console.log('[build-installer] Assembling single-file installer executable...')
if (existsSync(OUTPUT_EXE)) rmSync(OUTPUT_EXE, { force: true })

async function pipeFileToStream(srcPath, destStream) {
  await new Promise((resolvePipe, rejectPipe) => {
    const rs = createReadStream(srcPath, { highWaterMark: 1024 * 1024 })
    rs.on('error', rejectPipe)
    rs.on('end', resolvePipe)
    rs.pipe(destStream, { end: false })
  })
}

const outStream = createWriteStream(OUTPUT_EXE)
await pipeFileToStream(stubExe, outStream)
await pipeFileToStream(payloadZip, outStream)

const footer = Buffer.alloc(24)
footer.writeBigInt64LE(BigInt(stubSize), 0)
footer.writeBigInt64LE(BigInt(payloadSize), 8)
footer.write('LUCENTFX', 16, 8, 'ascii')

await new Promise((resolveEnd, rejectEnd) => {
  outStream.on('error', rejectEnd)
  outStream.end(footer, resolveEnd)
})

// Clean build temp directory
try {
  rmSync(BUILD_TMP_DIR, { recursive: true, force: true })
} catch {
  // Ignore
}

const finalMB = (statSync(OUTPUT_EXE).size / (1024 * 1024)).toFixed(2)
console.log(`[build-installer] Distributable installer ready: ${OUTPUT_EXE} (${finalMB} MB)`)
