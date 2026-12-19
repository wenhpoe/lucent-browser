import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'))
assert.ok(!report.fatalError && !report.cleanupError && report.toolCount >= 35)
for (const key of [
  'pausedClickBlocked', 'handbackClickAccepted', 'handbackSubmittedOnce', 'stoppedClickBlocked',
  'initOk', 'focusPreserved', 'noDuplicateClick', 'hudFreeScreenshot', 'realImageValid',
  'stdioColdStartAndChainOk', 'cliScreenshotFileOk', 'autoDiscoveryOk', 'takeoverPauseAndStopOk',
  'authGuardOk', 'cleanedUp', 'productUiOk', 'aiFilesOk', 'diagnosticsOk', 'networkOk', 'consoleOk',
  'staleReferenceRejected', 'sessionIsolationOk', 'crossWindowOk', 'normalSessionOnly'
]) assert.equal(report[key], true, key)
assert.equal(report.diagnostics.length, 7)
assert.ok(report.diagnostics.every(check => check.ok === true))
const files = readdirSync('out/preload').filter(name => name.endsWith('.cjs'))
assert.deepEqual(files.sort(), ['chrome', 'installer', 'overlay', 'page'].map(name => name + '-preload.cjs'))
for (const file of files) assert.doesNotMatch(readFileSync('out/preload/' + file, 'utf8'), /require\(['"]\.\.?\//)
console.log('Verified isolated MCP report, product UI and four standalone preloads')
