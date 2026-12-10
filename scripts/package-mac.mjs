import { execFileSync } from 'child_process'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const ROOT_PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
const OUT_SRC = join(ROOT, 'out')
const VERSION = ROOT_PKG.version || '1.0.0'
const ARCH =
  process.env.LUCENT_MAC_ARCH === 'arm64'
    ? 'arm64'
    : process.env.LUCENT_MAC_ARCH === 'x64'
      ? 'x64'
      : process.arch === 'arm64'
        ? 'arm64'
        : 'x64'
const RELEASE_MAC_DIR = join(ROOT, 'release', 'mac')
const APP_BUNDLE = join(RELEASE_MAC_DIR, 'Lucent Browser.app')
const DMG_STAGING = join(ROOT, 'release', '.dmg-staging')
const OUTPUT_DMG = join(ROOT, 'release', `Lucent-Browser-${VERSION}-mac-${ARCH}.dmg`)

if (process.platform !== 'darwin') {
  console.error('[package-mac] macOS .app/.dmg must be built on macOS (or via .github/workflows/release.yml).')
  process.exit(1)
}

if (!existsSync(join(OUT_SRC, 'main', 'index.js'))) {
  throw new Error('Build output missing. Run "pnpm run build" first.')
}

let ELECTRON_APP_SRC = join(ROOT, 'node_modules', 'electron', 'dist', 'Electron.app')
const CROSS_ELECTRON_DIR = join(ROOT, 'release', `.electron-darwin-${ARCH}`)
if (ARCH !== process.arch) {
  const electronPkg = JSON.parse(
    readFileSync(join(ROOT, 'node_modules', 'electron', 'package.json'), 'utf-8')
  )
  const elVer = electronPkg.version
  const zipPath = join(ROOT, 'release', `electron-v${elVer}-darwin-${ARCH}.zip`)
  const dlUrl = `https://github.com/electron/electron/releases/download/v${elVer}/electron-v${elVer}-darwin-${ARCH}.zip`
  mkdirSync(join(ROOT, 'release'), { recursive: true })
  if (existsSync(CROSS_ELECTRON_DIR)) rmSync(CROSS_ELECTRON_DIR, { recursive: true, force: true })
  mkdirSync(CROSS_ELECTRON_DIR, { recursive: true })
  console.log(`[package-mac] Cross-packaging darwin-${ARCH}: downloading Electron v${elVer}...`)
  execFileSync('curl', ['-fsSL', '-o', zipPath, dlUrl], { stdio: 'inherit' })
  execFileSync('ditto', ['-x', '-k', zipPath, CROSS_ELECTRON_DIR], { stdio: 'inherit' })
  rmSync(zipPath, { force: true })
  ELECTRON_APP_SRC = join(CROSS_ELECTRON_DIR, 'Electron.app')
}

if (!existsSync(ELECTRON_APP_SRC)) {
  throw new Error(`Electron.app not found at ${ELECTRON_APP_SRC}. Run "pnpm install" on macOS first.`)
}

console.log(`[package-mac] Building Lucent Browser.app (macOS ${ARCH})...`)
if (existsSync(RELEASE_MAC_DIR)) rmSync(RELEASE_MAC_DIR, { recursive: true, force: true })
mkdirSync(RELEASE_MAC_DIR, { recursive: true })

// Preserve all macOS Framework symlinks cleanly via native ditto / cp -R
execFileSync('cp', ['-R', ELECTRON_APP_SRC, APP_BUNDLE], { stdio: 'inherit' })

const contentsDir = join(APP_BUNDLE, 'Contents')
const macosDir = join(contentsDir, 'MacOS')
const resourcesDir = join(contentsDir, 'Resources')
const appDir = join(resourcesDir, 'app')

// Rename Electron binary -> Lucent
const oldBin = join(macosDir, 'Electron')
const newBin = join(macosDir, 'Lucent')
if (existsSync(oldBin)) {
  renameSync(oldBin, newBin)
}

// Rename all macOS Helper .app bundles so Activity Monitor displays "Lucent Helper (Renderer/GPU)" instead of "Electron Helper"
const frameworksDirForRename = join(contentsDir, 'Frameworks')
const helperVariants = [
  { suffix: '', idSuffix: '' },
  { suffix: ' (GPU)', idSuffix: '.GPU' },
  { suffix: ' (Plugin)', idSuffix: '.Plugin' },
  { suffix: ' (Renderer)', idSuffix: '.Renderer' }
]
for (const hv of helperVariants) {
  const oldHelperName = `Electron Helper${hv.suffix}`
  const newHelperName = `Lucent Helper${hv.suffix}`
  const oldHelperBundle = join(frameworksDirForRename, `${oldHelperName}.app`)
  const newHelperBundle = join(frameworksDirForRename, `${newHelperName}.app`)
  if (!existsSync(oldHelperBundle)) continue
  renameSync(oldHelperBundle, newHelperBundle)
  const oldHelperBin = join(newHelperBundle, 'Contents', 'MacOS', oldHelperName)
  const newHelperBin = join(newHelperBundle, 'Contents', 'MacOS', newHelperName)
  if (existsSync(oldHelperBin)) {
    renameSync(oldHelperBin, newHelperBin)
  }
  const helperPlistPath = join(newHelperBundle, 'Contents', 'Info.plist')
  if (existsSync(helperPlistPath)) {
    let plist = readFileSync(helperPlistPath, 'utf-8')
    plist = plist
      .replace(new RegExp(oldHelperName.replace(/[()]/g, '\\$&'), 'g'), newHelperName)
      .replace(
        /<key>CFBundleIdentifier<\/key>\s*<string>[^<]*<\/string>/,
        `<key>CFBundleIdentifier</key>\n  <string>ai.lucent.browser.helper${hv.idSuffix}</string>`
      )
      .replace(
        /<key>CFBundleName<\/key>\s*<string>[^<]*<\/string>/,
        `<key>CFBundleName</key>\n  <string>${newHelperName}</string>`
      )
      .replace(
        /<key>CFBundleDisplayName<\/key>\s*<string>[^<]*<\/string>/,
        `<key>CFBundleDisplayName</key>\n  <string>${newHelperName}</string>`
      )
      .replace(
        /<key>CFBundleExecutable<\/key>\s*<string>[^<]*<\/string>/,
        `<key>CFBundleExecutable</key>\n  <string>${newHelperName}</string>`
      )
    writeFileSync(helperPlistPath, plist, 'utf-8')
  }
}

const defaultAsar = join(resourcesDir, 'default_app.asar')
if (existsSync(defaultAsar)) rmSync(defaultAsar, { force: true })

// Copy Apple ICNS icon
const icnsSrc = join(ROOT, 'assets', 'icons', 'lucent.icns')
if (existsSync(icnsSrc)) {
  cpSync(icnsSrc, join(resourcesDir, 'lucent.icns'))
}

// Write complete native macOS Info.plist with URL Schemes (http/https) & High-DPI flags
const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>Lucent</string>
  <key>CFBundleExecutable</key>
  <string>Lucent</string>
  <key>CFBundleIconFile</key>
  <string>lucent</string>
  <key>CFBundleIdentifier</key>
  <string>ai.lucent.browser</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Lucent</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.productivity</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
  <key>CFBundleURLTypes</key>
  <array>
    <dict>
      <key>CFBundleURLName</key>
      <string>Web site URL</string>
      <key>CFBundleURLSchemes</key>
      <array>
        <string>http</string>
        <string>https</string>
      </array>
    </dict>
  </array>
  <key>CFBundleDocumentTypes</key>
  <array>
    <dict>
      <key>CFBundleTypeExtensions</key>
      <array>
        <string>html</string>
        <string>htm</string>
      </array>
      <key>CFBundleTypeName</key>
      <string>HTML Document</string>
      <key>CFBundleTypeRole</key>
      <string>Viewer</string>
    </dict>
  </array>
</dict>
</plist>
`
writeFileSync(join(contentsDir, 'Info.plist'), infoPlist, 'utf-8')

// Copy compiled app bundle + assets + MCP tools
mkdirSync(appDir, { recursive: true })
cpSync(OUT_SRC, join(appDir, 'out'), { recursive: true, dereference: true })

const iconsSrc = join(ROOT, 'assets', 'icons')
if (existsSync(iconsSrc)) {
  cpSync(iconsSrc, join(appDir, 'assets', 'icons'), { recursive: true, dereference: true })
}

const mcpSrc = join(ROOT, 'mcp')
if (existsSync(mcpSrc)) {
  cpSync(mcpSrc, join(resourcesDir, 'mcp'), { recursive: true, dereference: true })
  cpSync(mcpSrc, join(appDir, 'mcp'), { recursive: true, dereference: true })
}

const rootPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
writeFileSync(
  join(appDir, 'package.json'),
  JSON.stringify(
    {
      name: rootPkg.name || 'lucent-browser',
      version: VERSION,
      description: rootPkg.description,
      main: './out/main/index.js'
    },
    null,
    2
  ),
  'utf-8'
)

// Bundle minimal runtime dependencies (dereferenced from pnpm store)
const RUNTIME_ROOTS = ['@mozilla/readability', 'linkedom', 'turndown']
const targetNodeModules = join(appDir, 'node_modules')
mkdirSync(targetNodeModules, { recursive: true })
const copied = new Set()

function copyPackageGraph(pkgName, searchFromDir) {
  if (copied.has(pkgName)) return
  let pkgDir = join(searchFromDir, 'node_modules', pkgName)
  if (!existsSync(pkgDir)) {
    let cur = searchFromDir
    while (cur && cur.length >= ROOT.length) {
      const candidate = join(cur, 'node_modules', pkgName)
      if (existsSync(candidate)) {
        pkgDir = candidate
        break
      }
      const parent = dirname(cur)
      if (parent === cur) break
      cur = parent
    }
  }
  if (!existsSync(pkgDir)) pkgDir = join(ROOT, 'node_modules', pkgName)
  if (!existsSync(pkgDir)) return

  const realPkgDir = realpathSync(pkgDir)
  const destDir = join(targetNodeModules, pkgName)
  mkdirSync(dirname(destDir), { recursive: true })
  cpSync(realPkgDir, destDir, {
    recursive: true,
    dereference: true,
    filter: (src) => !src.includes(`${join(realPkgDir, 'node_modules')}`)
  })
  copied.add(pkgName)

  const pkgJsonPath = join(realPkgDir, 'package.json')
  if (existsSync(pkgJsonPath)) {
    try {
      const meta = JSON.parse(readFileSync(pkgJsonPath, 'utf-8'))
      const deps = Object.keys(meta.dependencies || {})
      const pnpmParent = dirname(realPkgDir)
      for (const dep of deps) {
        const siblingBase = pkgName.startsWith('@')
          ? dirname(dirname(realPkgDir))
          : dirname(realPkgDir)
        copyPackageGraph(dep, dirname(siblingBase))
        if (!copied.has(dep)) copyPackageGraph(dep, pnpmParent)
      }
    } catch {
      // Ignore
    }
  }
}

for (const rootDep of RUNTIME_ROOTS) copyPackageGraph(rootDep, ROOT)
console.log(`[package-mac] Bundled ${copied.size} minimal runtime packages.`)

// Ad-hoc sign inside-out with explicit Electron JIT + library-validation entitlements
// (avoiding deprecated `codesign --deep` which strips helper entitlements on Apple Silicon)
const entitlementsPath = join(ROOT, 'release', '.entitlements.plist')
writeFileSync(
  entitlementsPath,
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-jit</key>
  <true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
  <true/>
  <key>com.apple.security.cs.disable-library-validation</key>
  <true/>
</dict>
</plist>
`,
  'utf-8'
)

try {
  const frameworksDir = join(contentsDir, 'Frameworks')
  if (existsSync(frameworksDir)) {
    // Sign nested frameworks first, then Helper .app bundles with JIT/library entitlements
    const entries = execFileSync('ls', ['-1', frameworksDir], { encoding: 'utf-8' })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    const frameworks = entries.filter((e) => e.endsWith('.framework'))
    const helpers = entries.filter((e) => e.endsWith('.app'))
    for (const fw of frameworks) {
      execFileSync('codesign', ['--force', '--sign', '-', join(frameworksDir, fw)], {
        stdio: 'inherit'
      })
    }
    for (const helper of helpers) {
      execFileSync(
        'codesign',
        ['--force', '--sign', '-', '--entitlements', entitlementsPath, join(frameworksDir, helper)],
        { stdio: 'inherit' }
      )
    }
  }
  execFileSync(
    'codesign',
    ['--force', '--sign', '-', '--entitlements', entitlementsPath, APP_BUNDLE],
    { stdio: 'inherit' }
  )
} catch (err) {
  console.warn('[package-mac] Warning: ad-hoc codesign skipped:', err?.message || err)
} finally {
  if (existsSync(entitlementsPath)) rmSync(entitlementsPath, { force: true })
}

// Assemble macOS DMG staging folder with:
//   1. Lucent Browser.app (drag to Applications directly)
//   2. Install Lucent Browser.app (opens our Liquid Glass Installer Wizard with 1-click AI Skill & Login Item!)
//   3. Applications symlink
console.log('[package-mac] Creating DMG staging volume...')
if (existsSync(DMG_STAGING)) rmSync(DMG_STAGING, { recursive: true, force: true })
mkdirSync(DMG_STAGING, { recursive: true })
execFileSync('cp', ['-R', APP_BUNDLE, join(DMG_STAGING, 'Lucent Browser.app')], { stdio: 'inherit' })
symlinkSync('/Applications', join(DMG_STAGING, 'Applications'))

// Lightweight Liquid Glass Installer Launcher .app inside the DMG
const wizardApp = join(DMG_STAGING, '安装向导 · Install Lucent.app')
mkdirSync(join(wizardApp, 'Contents', 'MacOS'), { recursive: true })
mkdirSync(join(wizardApp, 'Contents', 'Resources'), { recursive: true })
if (existsSync(icnsSrc)) {
  cpSync(icnsSrc, join(wizardApp, 'Contents', 'Resources', 'lucent.icns'))
}
const wizardScript = `#!/bin/bash
DIR="$(cd "$(dirname "$0")/../../.." && pwd)"
APP="$DIR/Lucent Browser.app"
exec "$APP/Contents/MacOS/Lucent" --installer --payload-dir="$APP"
`
const wizardBin = join(wizardApp, 'Contents', 'MacOS', 'LucentInstaller')
writeFileSync(wizardBin, wizardScript, 'utf-8')
chmodSync(wizardBin, 0o755)
writeFileSync(
  join(wizardApp, 'Contents', 'Info.plist'),
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDisplayName</key><string>Install Lucent Browser</string>
  <key>CFBundleExecutable</key><string>LucentInstaller</string>
  <key>CFBundleIconFile</key><string>lucent</string>
  <key>CFBundleIdentifier</key><string>ai.lucent.browser.installer</string>
  <key>CFBundleName</key><string>Install Lucent Browser</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
</dict>
</plist>
`,
  'utf-8'
)

if (existsSync(OUTPUT_DMG)) rmSync(OUTPUT_DMG, { force: true })
console.log(`[package-mac] Building compressed DMG -> ${OUTPUT_DMG}...`)
let dmgBuilt = false
for (let attempt = 1; attempt <= 4; attempt++) {
  try {
    if (existsSync(OUTPUT_DMG)) rmSync(OUTPUT_DMG, { force: true })
    execFileSync(
      'hdiutil',
      [
        'create',
        '-volname',
        'Lucent Browser',
        '-srcfolder',
        DMG_STAGING,
        '-ov',
        '-format',
        'UDZO',
        '-imagekey',
        'zlib-level=9',
        OUTPUT_DMG
      ],
      { stdio: 'inherit' }
    )
    dmgBuilt = true
    break
  } catch (err) {
    if (attempt >= 4) throw err
    console.warn(`[package-mac] hdiutil create attempt ${attempt} failed (Resource busy), retrying in ${attempt * 4}s...`)
    await new Promise((r) => setTimeout(r, attempt * 4000))
  }
}
if (!dmgBuilt) throw new Error('hdiutil create failed after retries')

if (existsSync(CROSS_ELECTRON_DIR)) rmSync(CROSS_ELECTRON_DIR, { recursive: true, force: true })
try {
  const archInfo = execFileSync('file', [newBin], { encoding: 'utf-8' }).trim()
  console.log(`[package-mac] Binary arch check: ${archInfo}`)
} catch {
  // Ignore
}
rmSync(DMG_STAGING, { recursive: true, force: true })
console.log(`[package-mac] macOS DMG ready: ${OUTPUT_DMG}`)
