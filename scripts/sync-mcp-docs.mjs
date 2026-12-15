import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = path => existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : ''
const input = ts.createSourceFile('agent-runtime.ts', read('src/main/mcp/agent-runtime.ts'), ts.ScriptTarget.Latest)
const declaration = input.statements.filter(ts.isVariableStatement)
  .flatMap(s => [...s.declarationList.declarations]).find(d => d.name.getText(input) === 'MCP_TOOL_DEFINITIONS')
function decode(node) {
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(decode)
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(p => [p.name.text, decode(p.initializer)]))
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  return JSON.parse(node.getText(input))
}
const tools = decode(declaration.initializer)
if (tools.length < 32 || new Set(tools.map(t => t.name)).size !== tools.length) throw Error('Invalid tool catalog')
function sync(path, content) {
  if (read(path) === content) return
  if (process.argv.includes('--check')) throw Error('MCP catalog drift in ' + path)
  writeFileSync(path, content)
}
const guide = read('docs/MCP_GUIDE.md')
const documented = new Set([...guide.matchAll(/\x60(lucent_[a-z_]+)\x60/g)].map(match => match[1]))
if (documented.size !== tools.length || tools.some(tool => !documented.has(tool.name))) {
  throw Error('MCP tool names in docs/MCP_GUIDE.md do not match the runtime')
}
sync('mcp/tool-catalog.json', JSON.stringify(tools, null, 2) + '\n')
const marker = '<!-- generated-mcp -->'
const cli = read('mcp/lucent-cli.mjs').split('Commands:\n')[1].split(String.fromCharCode(96))[0].trimEnd()
for (const path of ['README.md', 'mcp/skill/SKILL.md']) {
  const intro = read(path).split(marker)[0].trimEnd()
  const names = tools.map(t => '- ' + t.name).join('\n')
  sync(path, [intro, '', marker, '## Lucent CLI', '', '~~~', cli, '~~~', '', '## MCP (' + tools.length + ')', '', names, ''].join('\n'))
}
console.log(tools.length + ' MCP tools · CLI + Skill')
