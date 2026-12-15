import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const check = process.argv.includes('--check')
const sources = {
  'src/shared/version.ts': /(?<=LUCENT_APP_VERSION = ')[^']+/g,
  'docs/MCP_GUIDE.md': /(?<=指南（v)\d+\.\d+\.\d+(?:-[\w.]+)?/g,
  'mcp/skill/SKILL.md': /(?<= · v)\d+\.\d+\.\d+(?:-[\w.]+)?/g,
  'mcp/lucent-mcp.mjs': /(?<=serverInfo: \{ name: 'lucent-browser-mcp', version: ')[^']+/g,
  'README.md': /(?<=v)\d+\.\d+\.\d+(?:-[\w.]+)?/g,
  'website/index.html': /(?<=v|Lucent-Browser-|Lucent-Browser-Setup-)\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)[.\d]*)?/g,
  'website/app.js': /(?<=v|Lucent-Browser-|Lucent-Browser-Setup-)\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)[.\d]*)?/g,
  'android/app/build.gradle.kts': /(?<=\?: ")\d+\.\d+\.\d+(?:-[\w.]+)?(?=")/g
}
for (const [path, pattern] of Object.entries(sources)) {
  const source = readFileSync(path, 'utf8')
  if (!source.match(pattern)) throw new Error('Missing version in ' + path)
  const next = source.replace(pattern, version)
  if (source === next) continue
  if (check) throw new Error('Version drift in ' + path)
  writeFileSync(path, next)
}
console.log('Lucent ' + version + ' · ' + Object.keys(sources).length + ' files')
