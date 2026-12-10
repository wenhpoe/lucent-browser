import { execFileSync } from 'child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const DIST_SRC = join(ROOT, 'node_modules', 'electron', 'dist')
const OUT_SRC = join(ROOT, 'out')
const RELEASE_DIR = join(ROOT, 'release', 'Lucent-Browser')
const APP_DIR = join(RELEASE_DIR, 'resources', 'app')

if (!existsSync(DIST_SRC)) {
  throw new Error(`Electron dist not found at ${DIST_SRC}`)
}
if (!existsSync(join(OUT_SRC, 'main', 'index.js'))) {
  throw new Error('Build output missing. Run "pnpm run build" first.')
}

const oldExe = join(RELEASE_DIR, 'electron.exe')
const newExe = join(RELEASE_DIR, 'Lucent.exe')

let inPlaceUpdate = false
if (existsSync(RELEASE_DIR)) {
  try {
    console.log('[package-exe] Cleaning release directory...')
    rmSync(RELEASE_DIR, { recursive: true, force: true })
  } catch (err) {
    if (existsSync(newExe)) {
      console.log('[package-exe] Lucent.exe is currently open; updating resources/app in-place...')
      inPlaceUpdate = true
    } else {
      throw err
    }
  }
}

if (!inPlaceUpdate) {
  mkdirSync(RELEASE_DIR, { recursive: true })
  console.log('[package-exe] Copying Electron 35 runtime...')
  cpSync(DIST_SRC, RELEASE_DIR, { recursive: true, dereference: true })
  if (existsSync(oldExe)) {
    renameSync(oldExe, newExe)
  }
  const defaultAsar = join(RELEASE_DIR, 'resources', 'default_app.asar')
  if (existsSync(defaultAsar)) {
    rmSync(defaultAsar, { force: true })
  }
}

// Embed multi-resolution custom Lucent.ico & VersionInfo ("Lucent" / "Lucent Browser") natively into Lucent.exe
const rootPkgMeta = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
const appVersion = rootPkgMeta.version || '1.0.2'
const icoPath = join(ROOT, 'assets', 'icons', 'lucent.ico')
const embedScript = join(ROOT, 'scripts', 'embed-exe-icon.py')
if (!inPlaceUpdate && existsSync(icoPath) && existsSync(embedScript) && existsSync(newExe)) {
  try {
    execFileSync(
      'python',
      [
        embedScript,
        newExe,
        icoPath,
        '--version',
        appVersion,
        '--description',
        'Lucent',
        '--product',
        'Lucent Browser',
        '--company',
        'Lucent Studio',
        '--internal-name',
        'Lucent',
        '--original-filename',
        'Lucent.exe'
      ],
      { stdio: 'inherit' }
    )
  } catch (err) {
    console.warn('[package-exe] Warning: could not embed PE resources into Lucent.exe:', err?.message || err)
  }
}

console.log('[package-exe] Copying compiled app bundle into resources/app...')
if (existsSync(join(APP_DIR, 'out'))) {
  rmSync(join(APP_DIR, 'out'), { recursive: true, force: true })
}
mkdirSync(APP_DIR, { recursive: true })
cpSync(OUT_SRC, join(APP_DIR, 'out'), { recursive: true, dereference: true })

const iconsSrc = join(ROOT, 'assets', 'icons')
if (existsSync(iconsSrc)) {
  const iconsDest = join(APP_DIR, 'assets', 'icons')
  if (existsSync(iconsDest)) rmSync(iconsDest, { recursive: true, force: true })
  cpSync(iconsSrc, iconsDest, { recursive: true, dereference: true })
}

// Bundle zero-dependency MCP stdio bridge, Ego-Lite style CLI & Agent Skill alongside Lucent.exe
const mcpSrc = join(ROOT, 'mcp')
if (existsSync(mcpSrc)) {
  for (const dest of [join(RELEASE_DIR, 'mcp'), join(APP_DIR, 'mcp')]) {
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true })
    cpSync(mcpSrc, dest, { recursive: true, dereference: true })
  }
}

const rootPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
const appPkg = {
  name: rootPkg.name || 'lucent-browser',
  version: rootPkg.version || '1.0.0',
  description: rootPkg.description,
  main: './out/main/index.js'
}
writeFileSync(join(APP_DIR, 'package.json'), JSON.stringify(appPkg, null, 2), 'utf-8')

// Collect minimal runtime dependencies dynamically imported by main process (Dereferenced from pnpm store)
const RUNTIME_ROOTS = ['@mozilla/readability', 'linkedom', 'turndown']
const targetNodeModules = join(APP_DIR, 'node_modules')
mkdirSync(targetNodeModules, { recursive: true })

const copied = new Set()

function copyPackageGraph(pkgName, searchFromDir) {
  if (copied.has(pkgName)) return
  let pkgDir = join(searchFromDir, 'node_modules', pkgName)
  if (!existsSync(pkgDir)) {
    // Walk up pnpm .pnpm layout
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
  if (!existsSync(pkgDir)) {
    pkgDir = join(ROOT, 'node_modules', pkgName)
  }
  if (!existsSync(pkgDir)) {
    console.warn(`[package-exe] Warning: dependency ${pkgName} not found from ${searchFromDir}`)
    return
  }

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
        // In pnpm, sibling deps live right alongside realPkgDir inside .pnpm/<pkg>/node_modules/
        const siblingBase = pkgName.startsWith('@') ? dirname(dirname(realPkgDir)) : dirname(realPkgDir)
        copyPackageGraph(dep, dirname(siblingBase))
        if (!copied.has(dep)) {
          copyPackageGraph(dep, pnpmParent)
        }
      }
    } catch {
      // Ignore invalid package.json
    }
  }
}

for (const rootDep of RUNTIME_ROOTS) {
  copyPackageGraph(rootDep, ROOT)
}

console.log(`[package-exe] Bundled ${copied.size} minimal runtime packages:`, Array.from(copied).sort().join(', '))
console.log(`[package-exe] Standalone executable ready: ${newExe}`)
