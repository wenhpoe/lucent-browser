const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const ts = require('typescript')

exports.fixture = (t, mocks = {}) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'lucent-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const cache = new Map()
  const aliases = {
    electron: { app: { getPath: () => root, getVersion: () => '1.0.0' } },
    '@main/ai/page-extractor': {}, '@main/ai/llm-client': {}, '@main/installer/installer-engine': {},
    '@main/session/session-manager': { LUCENT_PARTITION: 'test' },
    ...mocks
  }
  function load(id, parent = path.join(__dirname, '../src/main')) {
    if (aliases[id]) return aliases[id]
    if (!id.startsWith('.') && !id.startsWith('@')) return require(id)
    const file = id.startsWith('@') ? path.join(__dirname, '../src', id.slice(1)) : path.resolve(parent, id)
    if (cache.has(file)) return cache.get(file)
    const api = {}
    cache.set(file, api)
    const source = fs.readFileSync(file + '.ts', 'utf8')
    const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS })
    const dir = path.dirname(file)
    new Function('exports', 'require', '__dirname', js)(api, key => load(key, dir), dir)
    return api
  }
  return { root, load: name => load('./' + name) }
}
