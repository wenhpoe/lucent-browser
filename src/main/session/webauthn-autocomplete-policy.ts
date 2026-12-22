export function stripWebAuthnAutocompleteToken(value: string | null): string | null {
  if (value == null) return null
  const tokens = value.trim().split(/\s+/).filter(Boolean)
  const withoutWebAuthn = tokens.filter(token => token.toLowerCase() !== 'webauthn')
  return withoutWebAuthn.length > 0 ? withoutWebAuthn.join(' ') : null
}
