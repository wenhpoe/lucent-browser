const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { fixture } = require('./load-main.cjs')

test('new profiles send native Canvas and WebRTC settings to pages', t => {
  const { root, load } = fixture(t)
  const { PrivacyShieldStore } = load('session/privacy-shield')
  const { BrowserManager } = load('window/browser-manager')
  const privacyShield = new PrivacyShieldStore()
  const messages = []
  BrowserManager.prototype.pushPrivacyShieldConfig.call({ privacyShield }, {
    isDestroyed: () => false,
    getURL: () => 'https://example.test/',
    send: (_channel, config) => messages.push(config)
  })
  assert.deepEqual(messages, [{
    blockWebRtcLeak: false,
    canvasFingerprintNoise: false,
    autoDismissCookies: true
  }])
  assert.equal(privacyShield.get().blockTrackers, true)
  assert.equal(fs.existsSync(path.join(root, 'lucent-privacy-shield.json')), false)
})

test('missing or invalid settings use native defaults without resetting saved preferences', t => {
  const { root, load } = fixture(t)
  const { PrivacyShieldStore } = load('session/privacy-shield')
  const file = path.join(root, 'lucent-privacy-shield.json')
  fs.writeFileSync(file, JSON.stringify({
    blockWebRtcLeak: 'false',
    autoDismissCookies: false,
    disabledDomains: ['example.test']
  }))
  assert.deepEqual(new PrivacyShieldStore().get(), {
    blockWebRtcLeak: false,
    canvasFingerprintNoise: false,
    autoDismissCookies: false,
    blockTrackers: true,
    disabledDomains: ['example.test']
  })
  fs.writeFileSync(file, '{')
  const recovered = new PrivacyShieldStore().get()
  assert.equal(recovered.blockWebRtcLeak, false)
  assert.equal(recovered.canvasFingerprintNoise, false)
})

test('saved protections survive restart and can be disabled independently', t => {
  const { root, load } = fixture(t)
  const { PrivacyShieldStore } = load('session/privacy-shield')
  fs.writeFileSync(path.join(root, 'lucent-privacy-shield.json'), JSON.stringify({
    blockWebRtcLeak: true,
    canvasFingerprintNoise: true
  }))
  const store = new PrivacyShieldStore()
  assert.equal(store.get().blockWebRtcLeak, true)
  assert.equal(store.get().canvasFingerprintNoise, true)
  store.update({ canvasFingerprintNoise: false })
  const restarted = new PrivacyShieldStore()
  assert.equal(restarted.get().blockWebRtcLeak, true)
  assert.equal(restarted.get().canvasFingerprintNoise, false)
  restarted.update({ blockWebRtcLeak: false })
  assert.equal(new PrivacyShieldStore().get().blockWebRtcLeak, false)
})
