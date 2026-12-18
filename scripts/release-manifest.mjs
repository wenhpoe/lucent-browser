import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const release = JSON.parse(readFileSync(0, 'utf8'))
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
if (release.tag_name.replace(/^v/, '') !== version) throw new Error('Release tag does not match package version')
const apkName = `Lucent-Browser-${version}-android.apk`
const fullBuild = process.env.ARM_ONLY !== 'true'

function androidChecksum(asset) {
  const published = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest ?? '')?.[1]?.toLowerCase()
  // A macOS-only rebuild does not replace or download the existing Android installer.
  if (!fullBuild) return published
  const apk = readFileSync('dist-release/' + apkName)
  const sha256 = createHash('sha256').update(apk).digest('hex')
  if (apk.length !== asset.size || (published && sha256 !== published)) {
    throw new Error('Published Android package differs from the signed build')
  }
  return sha256
}

const assets = release.assets.filter(a => a.name && a.name !== 'latest.json')
if (fullBuild && assets.filter(asset => asset.name === apkName).length !== 1) {
  throw new Error('Expected exactly one versioned Android APK')
}
const manifest = {
  tag_name: release.tag_name,
  name: release.name || 'Lucent Browser ' + release.tag_name,
  published_at: release.published_at,
  html_url: release.html_url,
  body: release.body || '',
  assets: assets.map(asset => ({
    name: asset.name,
    browser_download_url: asset.browser_download_url,
    size: asset.size,
    sha256: asset.name === apkName ? androidChecksum(asset) : undefined
  }))
}
process.stdout.write(JSON.stringify(manifest, null, 2) + '\n')
