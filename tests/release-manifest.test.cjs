const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function releaseFixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'lucent-manifest-'))
  t.after(() => fs.rmSync(cwd, { force: true, recursive: true }))
  const version = '1.8.0'
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ version }))
  const content = Buffer.from('update fixture')
  const sha256 = createHash('sha256').update(content).digest('hex')
  const name = 'Lucent-Browser-' + version + '-android.apk'
  const apk = { name, browser_download_url: 'https://example.invalid/' + name, size: content.length }
  const desktop = { name: 'mac.dmg', browser_download_url: 'https://example.invalid/mac.dmg', size: 500 }
  const data = { tag_name: 'v' + version, body: 'Notes', assets: [desktop, apk, { name: 'latest.json' }] }
  const exec = (armOnly = false) => spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/release-manifest.mjs')], {
    cwd, input: JSON.stringify(data), encoding: 'utf8', timeout: 10000,
    env: { ...process.env, ARM_ONLY: String(armOnly) }
  })
  function stage() {
    fs.mkdirSync(path.join(cwd, 'dist-release'))
    fs.writeFileSync(path.join(cwd, 'dist-release', name), content)
  }
  return { exec, stage, data, desktop, sha256, apk }
}

test('full manifest hashes the actual APK and preserves desktop assets', t => {
  const { exec, stage, data, desktop, apk, sha256 } = releaseFixture(t)
  stage()
  const result = exec()
  assert.equal(result.status, 0, result.stderr)
  const manifest = JSON.parse(result.stdout)
  assert.equal(manifest.tag_name, data.tag_name)
  assert.equal(manifest.body, data.body)
  assert.deepEqual(manifest.assets, [desktop, { ...apk, sha256 }])
})

test('reject incomplete uploads or checksum mismatches', t => {
  const { exec, stage, data, apk } = releaseFixture(t)
  stage()
  apk.digest = 'sha256:' + 'a'.repeat(64)
  assert.match(exec().stderr, /differs from the signed build/)
  delete apk.digest
  apk.size++
  assert.match(exec().stderr, /differs from the signed build/)
  data.assets = []
  assert.match(exec().stderr, /exactly one/)
})

test('macOS-only republish keeps the GitHub asset digest without a local APK', t => {
  const { apk, sha256, exec } = releaseFixture(t)
  apk.digest = 'sha256:' + sha256
  const result = exec(true)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).assets[1].sha256, sha256)
})
