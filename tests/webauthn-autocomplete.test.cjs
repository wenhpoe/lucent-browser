const assert = require('node:assert/strict')
const test = require('node:test')
const { fixture } = require('./load-main.cjs')

test('removes the conditional WebAuthn autocomplete token without changing password autofill', t => {
  const { load } = fixture(t)
  const { stripWebAuthnAutocompleteToken } = load('session/webauthn-autocomplete-policy')

  assert.equal(stripWebAuthnAutocompleteToken('username webauthn'), 'username')
  assert.equal(stripWebAuthnAutocompleteToken('USERNAME WebAuthn'), 'USERNAME')
  assert.equal(stripWebAuthnAutocompleteToken(' webauthn '), null)
  assert.equal(stripWebAuthnAutocompleteToken('current-password'), 'current-password')
  assert.equal(stripWebAuthnAutocompleteToken(null), null)
})
