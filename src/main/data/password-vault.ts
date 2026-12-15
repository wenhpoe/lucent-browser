import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  pbkdf2Sync,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual
} from 'crypto'
import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { hostname, userInfo } from 'os'
import { dirname, join } from 'path'
import type {
  PasswordEntrySummary,
  PasswordGenerateOptions,
  PasswordImportResult,
  PasswordStrength,
  PasswordTotpCode,
  PasswordUpsertInput,
  PasswordVaultStatus
} from '@shared/types'

interface StoredPasswordRecord {
  id: string
  origin: string
  host: string
  title: string
  username: string
  encryptedPassword: string
  encryptedTotpSecret?: string
  strength?: PasswordStrength
  notes?: string
  spaceId?: string
  createdAt: number
  updatedAt: number
  lastUsedAt?: number
  useCount: number
}

interface PersistedVaultFile {
  version: 1
  masterSalt?: string
  masterHash?: string
  /** AES-256-GCM wrapped 32-byte Vault Data Encryption Key (KEK derived from user's custom password via scrypt) */
  wrappedDek?: string
  autoLockMinutes: number
  neverSaveHosts: string[]
  entries: StoredPasswordRecord[]
}

const MULTI_PART_TLDS = new Set([
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'co.uk',
  'org.uk',
  'ac.uk',
  'co.jp',
  'ne.jp',
  'or.jp',
  'com.hk',
  'com.tw',
  'com.au',
  'com.sg',
  'co.kr'
])

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function normalizeOriginAndHost(rawUrl: string): { origin: string; host: string; originKey: string } | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (!host) return null
    const portSuffix = parsed.port ? `:${parsed.port}` : ''
    return {
      origin: parsed.origin,
      host,
      originKey: `${parsed.protocol}//${host}${portSuffix}`
    }
  } catch {
    return null
  }
}

export function normalizeOriginKey(rawUrl: string): string {
  return normalizeOriginAndHost(rawUrl)?.originKey ?? rawUrl.trim().toLowerCase()
}

export function getRegistrableBase(host: string): string {
  const clean = host.toLowerCase().replace(/^www\./, '')
  if (clean === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(':')) {
    return clean
  }
  const parts = clean.split('.').filter(Boolean)
  if (parts.length <= 2) return clean
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`
  }
  return lastTwo
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password || password.length < 8) return 'weak'
  let score = 0
  if (password.length >= 8) score++
  if (password.length >= 12) score++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
  if (/\d/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  if (score <= 2) return 'weak'
  if (score <= 3) return 'medium'
  return 'strong'
}

export function generateStrongPassword(opts?: PasswordGenerateOptions): string {
  const length = Math.max(10, Math.min(36, Math.round(opts?.length ?? 16)))
  const useUpper = opts?.uppercase !== false
  const useLower = opts?.lowercase !== false
  const useNumbers = opts?.numbers !== false
  const useSymbols = opts?.symbols !== false

  const pools: string[] = []
  if (useUpper) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ')
  if (useLower) pools.push('abcdefghijkmnopqrstuvwxyz')
  if (useNumbers) pools.push('23456789')
  if (useSymbols) pools.push('!@#$%^&*-_+=?')
  if (pools.length === 0) {
    pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789')
  }

  const allChars = pools.join('')
  const chars: string[] = []

  for (const pool of pools) {
    chars.push(pool[randomInt(0, pool.length)])
  }
  while (chars.length < length) {
    chars.push(allChars[randomInt(0, allChars.length)])
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  return chars.join('')
}

function parseTotpInput(raw: string): {
  secret: string
  period: number
  digits: number
  algorithm: 'sha1' | 'sha256' | 'sha512'
} | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^otpauth:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed)
      const secret = (u.searchParams.get('secret') || '').replace(/[\s-]/g, '').toUpperCase()
      if (!secret) return null
      const period = Math.max(10, Math.min(120, Number(u.searchParams.get('period') || 30) || 30))
      const digits = Number(u.searchParams.get('digits') || 6) === 8 ? 8 : 6
      const algoRaw = (u.searchParams.get('algorithm') || 'sha1').toLowerCase()
      const algorithm: 'sha1' | 'sha256' | 'sha512' =
        algoRaw === 'sha256' ? 'sha256' : algoRaw === 'sha512' ? 'sha512' : 'sha1'
      return { secret, period, digits, algorithm }
    } catch {
      return null
    }
  }
  const secret = trimmed.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/g, '')
  if (secret.length < 8 || !/^[A-Z2-7]+$/.test(secret)) return null
  return { secret, period: 30, digits: 6, algorithm: 'sha1' }
}

function decodeBase32(secret: string): Buffer | null {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '')
  if (!cleaned) return null
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i])
    if (idx === -1) return null
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function computeTotpCode(rawSecret: string, nowMs = Date.now()): PasswordTotpCode | null {
  const parsed = parseTotpInput(rawSecret)
  if (!parsed) return null
  const key = decodeBase32(parsed.secret)
  if (!key || key.length === 0) return null

  const epochSec = Math.floor(nowMs / 1000)
  const counter = Math.floor(epochSec / parsed.period)
  const remainingSeconds = parsed.period - (epochSec % parsed.period)

  const counterBuf = Buffer.alloc(8)
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  counterBuf.writeUInt32BE(counter >>> 0, 4)

  const hmac = createHmac(parsed.algorithm, key).update(counterBuf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)

  const mod = 10 ** parsed.digits
  const code = String(binary % mod).padStart(parsed.digits, '0')
  return { code, remainingSeconds, period: parsed.period }
}

function aesGcmEncrypt(plainBuf: Buffer, key: Buffer): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plainBuf), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`
}

function aesGcmDecrypt(packed: string, key: Buffer): Buffer | null {
  try {
    const parts = packed.split(':')
    if (parts.length !== 3) return null
    const iv = Buffer.from(parts[0], 'base64')
    const tag = Buffer.from(parts[1], 'base64')
    const data = Buffer.from(parts[2], 'base64')
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()])
  } catch {
    return null
  }
}

function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim().length > 0))
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/**
 * Local Zero-Plaintext Password Vault:
 * - Default mode: Encrypted at rest with Windows DPAPI (safeStorage) / AES-256-GCM fallback.
 * - Custom Protection Password mode: True envelope encryption — a 256-bit Data Encryption Key (DEK)
 *   encrypts every credential via AES-256-GCM (`vault:...`), and the DEK itself is wrapped by a
 *   scrypt-derived Key Encryption Key (KEK) from the user's custom password. When locked, the DEK
 *   is wiped from RAM (`fill(0)`), making stored credentials cryptographically unreadable without
 *   the custom password even under the same Windows user session.
 */
export class PasswordVaultStore {
  private filePath: string
  private state: PersistedVaultFile
  private fallbackKey: Buffer
  private unlockedDek: Buffer | null = null
  private locked: boolean
  private autoLockTimer: ReturnType<typeof setTimeout> | null = null
  private sessionFingerprintSalt: Buffer
  private summaryCache: PasswordEntrySummary[] | null = null
  private siteBaseIndex: Map<string, Array<{ host: string; spaceId?: string }>> | null = null
  private siteCountMemo = new Map<string, number>()
  private onChangeListeners = new Set<() => void>()

  constructor() {
    const userData = app.getPath('userData')
    this.filePath = join(userData, 'lucent-vault.json')
    this.sessionFingerprintSalt = randomBytes(16)
    let userName = 'lucent-user'
    try {
      userName = userInfo().username || userName
    } catch {
      // Ignore restricted env
    }
    this.fallbackKey = scryptSync(
      `${userData}|${hostname()}|${userName}|lucent-vault-v1`,
      'lucent-vault-fallback-salt',
      32
    )
    this.state = this.loadFromDisk()
    this.locked = Boolean(this.state.masterHash && this.state.masterSalt)
  }

  onChange(cb: () => void): () => void {
    this.onChangeListeners.add(cb)
    return () => {
      this.onChangeListeners.delete(cb)
    }
  }

  private invalidateCaches(): void {
    this.summaryCache = null
    this.siteBaseIndex = null
    this.siteCountMemo.clear()
  }

  private emitChange(): void {
    this.invalidateCaches()
    for (const cb of this.onChangeListeners) {
      try {
        cb()
      } catch {
        // Ignore listener error
      }
    }
  }

  private loadFromDisk(): PersistedVaultFile {
    try {
      if (!existsSync(this.filePath)) {
        return {
          version: 1,
          autoLockMinutes: 15,
          neverSaveHosts: [],
          entries: []
        }
      }
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf-8')) as Partial<PersistedVaultFile>
      return {
        version: 1,
        masterSalt: typeof parsed.masterSalt === 'string' ? parsed.masterSalt : undefined,
        masterHash: typeof parsed.masterHash === 'string' ? parsed.masterHash : undefined,
        wrappedDek: typeof parsed.wrappedDek === 'string' ? parsed.wrappedDek : undefined,
        autoLockMinutes:
          typeof parsed.autoLockMinutes === 'number' && parsed.autoLockMinutes >= 0
            ? parsed.autoLockMinutes
            : 15,
        neverSaveHosts: Array.isArray(parsed.neverSaveHosts)
          ? parsed.neverSaveHosts.filter((h): h is string => typeof h === 'string')
          : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : []
      }
    } catch {
      return {
        version: 1,
        autoLockMinutes: 15,
        neverSaveHosts: [],
        entries: []
      }
    }
  }

  private saveToDisk(): void {
    this.invalidateCaches()
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const payload = JSON.stringify(this.state, null, 2)
      const tmpPath = `${this.filePath}.${process.pid}.tmp`
      writeFileSync(tmpPath, payload, 'utf-8')
      renameSync(tmpPath, this.filePath)
    } catch {
      try {
        writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8')
      } catch {
        // Ignore disk errors cleanly
      }
    }
  }

  private isDpapiAvailable(): boolean {
    // On ad-hoc signed macOS builds, safeStorage synchronously triggers blocking Keychain modals.
    // Use our built-in AES-256-GCM encryption (or scrypt+AES-256-GCM master vault) on darwin instead.
    if (process.platform === 'darwin') return false
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  private deriveKekFromCustomPassword(password: string, saltHex: string): Buffer {
    return scryptSync(password, Buffer.from(saltHex, 'hex'), 32, { N: 16384, r: 8, p: 1 })
  }

  private encryptWithSystemBackend(plain: string): string {
    if (!plain) return ''
    if (this.isDpapiAvailable()) {
      try {
        return `dpapi:${safeStorage.encryptString(plain).toString('base64')}`
      } catch {
        // Fall through to AES-256-GCM fallback
      }
    }
    return `aes:${aesGcmEncrypt(Buffer.from(plain, 'utf8'), this.fallbackKey)}`
  }

  private encryptSecret(plain: string): string {
    if (!plain) return ''
    if (this.hasMasterPassword() && this.unlockedDek) {
      return `vault:${aesGcmEncrypt(Buffer.from(plain, 'utf8'), this.unlockedDek)}`
    }
    return this.encryptWithSystemBackend(plain)
  }

  private decryptSecret(blob?: string): string {
    if (!blob) return ''
    try {
      if (blob.startsWith('vault:')) {
        if (!this.unlockedDek) return ''
        const buf = aesGcmDecrypt(blob.slice(6), this.unlockedDek)
        return buf ? buf.toString('utf8') : ''
      }
      if (blob.startsWith('dpapi:')) {
        if (!this.isDpapiAvailable()) return ''
        return safeStorage.decryptString(Buffer.from(blob.slice(6), 'base64'))
      }
      if (blob.startsWith('aes:')) {
        const buf = aesGcmDecrypt(blob.slice(4), this.fallbackKey)
        return buf ? buf.toString('utf8') : ''
      }
    } catch {
      return ''
    }
    return ''
  }

  private wipeUnlockedDek(): void {
    if (this.unlockedDek) {
      this.unlockedDek.fill(0)
      this.unlockedDek = null
    }
  }

  private hashMasterPassword(password: string, saltHex: string): string {
    return pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), 150_000, 32, 'sha256').toString('hex')
  }

  private verifyMasterPassword(candidate: string): boolean {
    if (!this.state.masterHash || !this.state.masterSalt) return true
    const computed = Buffer.from(this.hashMasterPassword(candidate, this.state.masterSalt), 'hex')
    const expected = Buffer.from(this.state.masterHash, 'hex')
    if (computed.length !== expected.length) return false
    return timingSafeEqual(computed, expected)
  }

  private resetAutoLockTimer(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer)
      this.autoLockTimer = null
    }
    if (!this.hasMasterPassword() || this.locked || this.state.autoLockMinutes <= 0) {
      return
    }
    this.autoLockTimer = setTimeout(
      () => {
        this.lock()
      },
      this.state.autoLockMinutes * 60_000
    )
  }

  touchActivity(): void {
    if (!this.locked && this.hasMasterPassword()) {
      this.resetAutoLockTimer()
    }
  }

  dispose(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer)
      this.autoLockTimer = null
    }
    this.wipeUnlockedDek()
  }

  hasMasterPassword(): boolean {
    return Boolean(this.state.masterHash && this.state.masterSalt)
  }

  isLocked(): boolean {
    return this.hasMasterPassword() && (this.locked || (Boolean(this.state.wrappedDek) && !this.unlockedDek))
  }

  setMasterPassword(
    newPassword: string,
    currentPassword?: string
  ): { ok: boolean; error?: string } {
    const hadMaster = this.hasMasterPassword()
    if (hadMaster) {
      if (!currentPassword || !this.verifyMasterPassword(currentPassword)) {
        return { ok: false, error: '当前保护密码不正确' }
      }
      // Ensure DEK is unwrapped before re-keying or disabling
      if (this.state.wrappedDek && !this.unlockedDek && this.state.masterSalt) {
        const curKek = this.deriveKekFromCustomPassword(currentPassword, this.state.masterSalt)
        const unwrapped = aesGcmDecrypt(this.state.wrappedDek, curKek)
        curKek.fill(0)
        if (!unwrapped) {
          return { ok: false, error: '无法解封当前加密密钥，请检查原密码' }
        }
        this.unlockedDek = unwrapped
      }
    }

    const trimmed = newPassword.trim()
    if (!trimmed) {
      // Disable custom protection password: re-encrypt all vault:* secrets back to DPAPI/fallback
      for (const rec of this.state.entries) {
        if (rec.encryptedPassword.startsWith('vault:')) {
          const plain = this.decryptSecret(rec.encryptedPassword)
          if (plain) rec.encryptedPassword = this.encryptWithSystemBackend(plain)
        }
        if (rec.encryptedTotpSecret?.startsWith('vault:')) {
          const plainTotp = this.decryptSecret(rec.encryptedTotpSecret)
          rec.encryptedTotpSecret = plainTotp ? this.encryptWithSystemBackend(plainTotp) : undefined
        }
      }
      this.wipeUnlockedDek()
      this.state.masterSalt = undefined
      this.state.masterHash = undefined
      this.state.wrappedDek = undefined
      this.locked = false
      this.resetAutoLockTimer()
      this.saveToDisk()
      this.emitChange()
      return { ok: true }
    }

    if (trimmed.length < 4) {
      return { ok: false, error: '保护密码至少需要 4 位字符' }
    }

    // Decrypt existing records before switching to new DEK (when upgrading from DPAPI-only mode)
    const plainSnapshot = new Map<string, { pw: string; totp?: string }>()
    for (const rec of this.state.entries) {
      plainSnapshot.set(rec.id, {
        pw: this.decryptSecret(rec.encryptedPassword),
        totp: rec.encryptedTotpSecret ? this.decryptSecret(rec.encryptedTotpSecret) : undefined
      })
    }

    const dek = this.unlockedDek ? Buffer.from(this.unlockedDek) : randomBytes(32)
    const salt = randomBytes(16).toString('hex')
    const kek = this.deriveKekFromCustomPassword(trimmed, salt)
    const wrappedDek = aesGcmEncrypt(dek, kek)
    kek.fill(0)

    this.wipeUnlockedDek()
    this.unlockedDek = dek
    this.state.masterSalt = salt
    this.state.masterHash = this.hashMasterPassword(trimmed, salt)
    this.state.wrappedDek = wrappedDek
    this.locked = false

    // Re-encrypt every record using the custom-password-protected AES-256-GCM DEK
    for (const rec of this.state.entries) {
      const snap = plainSnapshot.get(rec.id)
      if (snap?.pw) {
        rec.encryptedPassword = `vault:${aesGcmEncrypt(Buffer.from(snap.pw, 'utf8'), dek)}`
        rec.strength = evaluatePasswordStrength(snap.pw)
      }
      if (snap?.totp) {
        rec.encryptedTotpSecret = `vault:${aesGcmEncrypt(Buffer.from(snap.totp, 'utf8'), dek)}`
      }
    }

    this.resetAutoLockTimer()
    this.saveToDisk()
    this.emitChange()
    return { ok: true }
  }

  unlock(masterPassword: string): { ok: boolean; error?: string } {
    if (!this.hasMasterPassword()) {
      this.locked = false
      return { ok: true }
    }
    if (!this.verifyMasterPassword(masterPassword)) {
      return { ok: false, error: '保护密码错误，请重试' }
    }
    if (this.state.wrappedDek && this.state.masterSalt) {
      const kek = this.deriveKekFromCustomPassword(masterPassword, this.state.masterSalt)
      const dek = aesGcmDecrypt(this.state.wrappedDek, kek)
      kek.fill(0)
      if (!dek || dek.length !== 32) {
        return { ok: false, error: '密钥校验失败，请重试' }
      }
      this.wipeUnlockedDek()
      this.unlockedDek = dek
    }
    this.locked = false
    this.resetAutoLockTimer()
    this.emitChange()
    return { ok: true }
  }

  lock(): void {
    if (!this.hasMasterPassword()) return
    this.locked = true
    this.wipeUnlockedDek()
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer)
      this.autoLockTimer = null
    }
    this.emitChange()
  }

  setAutoLockMinutes(minutes: number): void {
    const clamped = Math.max(0, Math.min(240, Math.round(minutes)))
    this.state.autoLockMinutes = clamped
    this.saveToDisk()
    this.resetAutoLockTimer()
    this.emitChange()
  }

  private buildSummaryList(): PasswordEntrySummary[] {
    if (this.isLocked()) {
      return []
    }
    if (this.summaryCache) {
      return this.summaryCache
    }
    const fingerprintCounts = new Map<string, number>()
    const perEntryMeta = new Map<string, { strength: PasswordStrength; fp: string }>()

    for (const rec of this.state.entries) {
      const plain = this.decryptSecret(rec.encryptedPassword)
      const strength = plain ? evaluatePasswordStrength(plain) : rec.strength ?? 'weak'
      const fp = plain
        ? createHash('sha256')
            .update(this.sessionFingerprintSalt)
            .update(plain)
            .digest('hex')
        : ''
      perEntryMeta.set(rec.id, { strength, fp })
      if (fp) {
        fingerprintCounts.set(fp, (fingerprintCounts.get(fp) ?? 0) + 1)
      }
    }

    this.summaryCache = this.state.entries
      .map((rec) => {
        const meta = perEntryMeta.get(rec.id)
        const count = meta?.fp ? fingerprintCounts.get(meta.fp) ?? 1 : 1
        return {
          id: rec.id,
          origin: rec.origin,
          host: rec.host,
          title: rec.title,
          username: rec.username,
          hasTotp: Boolean(rec.encryptedTotpSecret),
          notes: rec.notes,
          spaceId: rec.spaceId,
          strength: meta?.strength ?? 'weak',
          reusedCount: count > 1 ? count : 0,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          lastUsedAt: rec.lastUsedAt,
          useCount: rec.useCount
        }
      })
      .sort((a, b) => (b.lastUsedAt ?? b.updatedAt) - (a.lastUsedAt ?? a.updatedAt))
    return this.summaryCache
  }

  private ensureSiteBaseIndex(): Map<string, Array<{ host: string; spaceId?: string }>> {
    if (this.siteBaseIndex) return this.siteBaseIndex
    const idx = new Map<string, Array<{ host: string; spaceId?: string }>>()
    for (const rec of this.state.entries) {
      const base = getRegistrableBase(rec.host)
      const list = idx.get(base)
      const item = { host: rec.host, spaceId: rec.spaceId }
      if (list) list.push(item)
      else idx.set(base, [item])
    }
    this.siteBaseIndex = idx
    return idx
  }

  isIsolated: (spaceId: string) => boolean = () => false

  private matchesScope(owner?: string, space?: string): boolean {
    if (owner) return owner === space
    return !space || !this.isIsolated(space)
  }

  countMatchesForSite(url: string, spaceId?: string): number {
    if (!url || url.startsWith('lucent://')) return 0
    const cacheKey = `${url}\0${spaceId || ''}`
    const cached = this.siteCountMemo.get(cacheKey)
    if (cached !== undefined) return cached

    const parsed = normalizeOriginAndHost(url)
    if (!parsed) {
      if (this.siteCountMemo.size > 512) this.siteCountMemo.clear()
      this.siteCountMemo.set(cacheKey, 0)
      return 0
    }
    const pageHost = parsed.host
    const pageBase = getRegistrableBase(pageHost)
    const bucket = this.ensureSiteBaseIndex().get(pageBase)
    let count = 0
    if (bucket) {
      for (const rec of bucket) {
        if (!this.matchesScope(rec.spaceId, spaceId)) continue
        if (rec.host === pageHost || getRegistrableBase(rec.host) === pageBase) {
          count++
        }
      }
    }
    if (this.siteCountMemo.size > 512) this.siteCountMemo.clear()
    this.siteCountMemo.set(cacheKey, count)
    return count
  }

  getStatus(): PasswordVaultStatus {
    const locked = this.isLocked()
    const summaries = locked ? [] : this.buildSummaryList()
    let weakCount = 0
    let reusedCount = 0
    let totpCount = 0
    if (locked) {
      for (const rec of this.state.entries) {
        if (rec.strength === 'weak') weakCount++
        if (rec.encryptedTotpSecret) totpCount++
      }
    } else {
      for (const item of summaries) {
        if (item.strength === 'weak') weakCount++
        if (item.reusedCount > 1) reusedCount++
        if (item.hasTotp) totpCount++
      }
    }
    const encryptionBackend: PasswordVaultStatus['encryptionBackend'] = this.hasMasterPassword()
      ? 'custom-password-aes256'
      : this.isDpapiAvailable()
        ? 'dpapi'
        : 'aes-fallback'

    return {
      hasMasterPassword: this.hasMasterPassword(),
      isLocked: locked,
      autoLockMinutes: this.state.autoLockMinutes,
      encryptionBackend,
      totalCount: this.state.entries.length,
      weakCount,
      reusedCount,
      totpCount,
      neverSaveHosts: [...this.state.neverSaveHosts]
    }
  }

  listEntries(query?: string, spaceId?: string): PasswordEntrySummary[] {
    if (this.isLocked()) return []
    let list = this.buildSummaryList()
    if (spaceId) {
      list = list.filter(item => this.matchesScope(item.spaceId, spaceId))
    }
    if (query?.trim()) {
      const q = query.trim().toLowerCase()
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.host.toLowerCase().includes(q) ||
          item.username.toLowerCase().includes(q) ||
          (item.notes?.toLowerCase().includes(q) ?? false)
      )
    }
    return list
  }

  hasEntriesForSite(url: string, spaceId?: string): boolean {
    const parsed = normalizeOriginAndHost(url)
    if (!parsed) return false
    const pageHost = parsed.host
    const pageBase = getRegistrableBase(pageHost)
    return this.state.entries.some((item) => {
      if (!this.matchesScope(item.spaceId, spaceId)) return false
      return item.host === pageHost || getRegistrableBase(item.host) === pageBase
    })
  }

  matchForSite(url: string, spaceId?: string): PasswordEntrySummary[] {
    if (this.isLocked()) return []
    const parsed = normalizeOriginAndHost(url)
    if (!parsed) return []
    const pageHost = parsed.host
    const pageBase = getRegistrableBase(pageHost)
    const pageOriginKey = parsed.originKey

    const summaries = this.buildSummaryList()
    const scored: Array<{ item: PasswordEntrySummary; score: number }> = []

    for (const item of summaries) {
      if (!this.matchesScope(item.spaceId, spaceId)) continue
      const exactOrigin = normalizeOriginKey(item.origin) === pageOriginKey
      const exactHost = item.host === pageHost
      const sameSite = exactOrigin || exactHost || getRegistrableBase(item.host) === pageBase
      if (!sameSite) continue

      let score = exactOrigin ? 40 : exactHost ? 20 : 10
      if (spaceId && item.spaceId === spaceId) score += 15
      scored.push({ item, score })
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return (b.item.lastUsedAt ?? b.item.updatedAt) - (a.item.lastUsedAt ?? a.item.updatedAt)
    })
    return scored.map((s) => s.item)
  }

  isNeverSaveHost(urlOrHost: string): boolean {
    const parsed = normalizeOriginAndHost(urlOrHost)
    const host = parsed ? parsed.host : urlOrHost.trim().toLowerCase().replace(/^www\./, '')
    return this.state.neverSaveHosts.includes(host)
  }

  addNeverSaveHost(urlOrHost: string): void {
    const parsed = normalizeOriginAndHost(urlOrHost)
    const host = parsed ? parsed.host : urlOrHost.trim().toLowerCase().replace(/^www\./, '')
    if (!host) return
    if (!this.state.neverSaveHosts.includes(host)) {
      this.state.neverSaveHosts.unshift(host)
      this.saveToDisk()
      this.emitChange()
    }
  }

  removeNeverSaveHost(host: string): void {
    const clean = host.trim().toLowerCase().replace(/^www\./, '')
    this.state.neverSaveHosts = this.state.neverSaveHosts.filter((h) => h !== clean)
    this.saveToDisk()
    this.emitChange()
  }

  inspectSubmission(
    url: string,
    username: string,
    password: string,
    spaceId?: string
  ): { kind: 'ignore' | 'new' | 'update'; existingId?: string; host: string; origin: string } {
    const parsed = normalizeOriginAndHost(url)
    if (!parsed || !password) {
      return { kind: 'ignore', host: '', origin: '' }
    }
    if (this.isNeverSaveHost(parsed.host)) {
      return { kind: 'ignore', host: parsed.host, origin: parsed.origin }
    }

    const cleanUser = username.trim()
    const targetOriginKey = parsed.originKey

    const matching = this.state.entries.find((rec) => {
      if (!this.matchesScope(rec.spaceId, spaceId)) return false
      if (normalizeOriginKey(rec.origin) !== targetOriginKey) return false
      return rec.username.trim().toLowerCase() === cleanUser.toLowerCase()
    })

    if (matching) {
      if (this.isLocked()) {
        return { kind: 'update', existingId: matching.id, host: parsed.host, origin: parsed.origin }
      }
      const existingPlain = this.decryptSecret(matching.encryptedPassword)
      if (existingPlain === password) {
        matching.lastUsedAt = Date.now()
        matching.useCount = (matching.useCount || 0) + 1
        this.summaryCache = null
        this.saveToDisk()
        return { kind: 'ignore', existingId: matching.id, host: parsed.host, origin: parsed.origin }
      }
      return { kind: 'update', existingId: matching.id, host: parsed.host, origin: parsed.origin }
    }

    return { kind: 'new', host: parsed.host, origin: parsed.origin }
  }

  upsertEntry(input: PasswordUpsertInput): PasswordEntrySummary | null {
    if (this.isLocked()) return null
    const parsed = normalizeOriginAndHost(input.origin)
    if (!parsed) return null

    const now = Date.now()
    const cleanUser = input.username.trim()
    const cleanTitle = input.title?.trim() || parsed.host
    const cleanNotes = input.notes?.trim() || undefined
    const cleanSpaceId = input.spaceId?.trim() || undefined

    let encryptedTotp: string | undefined
    const hasTotpField = typeof input.totpSecret === 'string'
    if (hasTotpField && input.totpSecret!.trim()) {
      const validTotp = parseTotpInput(input.totpSecret!)
      if (validTotp) {
        encryptedTotp = this.encryptSecret(input.totpSecret!.trim())
      }
    }

    let target: StoredPasswordRecord | undefined
    if (input.id) {
      target = this.state.entries.find((e) => e.id === input.id)
    }
    if (!target) {
      target = this.state.entries.find(
        (e) =>
          normalizeOriginKey(e.origin) === parsed.originKey &&
          e.username.trim().toLowerCase() === cleanUser.toLowerCase() &&
          (e.spaceId || '') === (cleanSpaceId || '')
      )
    }

    if (target) {
      target.origin = parsed.origin
      target.host = parsed.host
      target.title = cleanTitle
      target.username = cleanUser
      if (input.password) {
        target.encryptedPassword = this.encryptSecret(input.password)
        target.strength = evaluatePasswordStrength(input.password)
      }
      if (hasTotpField) {
        target.encryptedTotpSecret = input.totpSecret!.trim() ? encryptedTotp : undefined
      }
      target.notes = cleanNotes
      target.spaceId = cleanSpaceId
      target.updatedAt = now
    } else {
      if (!input.password) return null
      target = {
        id: `pwd-${now}-${randomBytes(3).toString('hex')}`,
        origin: parsed.origin,
        host: parsed.host,
        title: cleanTitle,
        username: cleanUser,
        encryptedPassword: this.encryptSecret(input.password),
        encryptedTotpSecret: encryptedTotp,
        strength: evaluatePasswordStrength(input.password),
        notes: cleanNotes,
        spaceId: cleanSpaceId,
        createdAt: now,
        updatedAt: now,
        useCount: 0
      }
      this.state.entries.unshift(target)
    }

    this.state.neverSaveHosts = this.state.neverSaveHosts.filter((h) => h !== parsed.host)

    this.touchActivity()
    this.saveToDisk()
    this.emitChange()
    return this.buildSummaryList().find((s) => s.id === target!.id) ?? null
  }

  deleteEntry(id: string): boolean {
    if (this.isLocked()) return false
    const prev = this.state.entries.length
    this.state.entries = this.state.entries.filter((e) => e.id !== id)
    if (this.state.entries.length === prev) return false
    this.touchActivity()
    this.saveToDisk()
    this.emitChange()
    return true
  }

  revealSecret(id: string): { password: string; totpSecret?: string } | null {
    if (this.isLocked()) return null
    const rec = this.state.entries.find((e) => e.id === id)
    if (!rec) return null
    this.touchActivity()
    return {
      password: this.decryptSecret(rec.encryptedPassword),
      totpSecret: rec.encryptedTotpSecret ? this.decryptSecret(rec.encryptedTotpSecret) : undefined
    }
  }

  getCredentialForAutofill(
    id: string,
    targetUrl: string
  ): { username: string; password: string; totpCode?: string } | null {
    if (this.isLocked()) return null
    const rec = this.state.entries.find((e) => e.id === id)
    if (!rec) return null
    const parsedTarget = normalizeOriginAndHost(targetUrl)
    if (!parsedTarget) return null

    if (
      rec.host !== parsedTarget.host &&
      getRegistrableBase(rec.host) !== getRegistrableBase(parsedTarget.host)
    ) {
      return null
    }

    rec.lastUsedAt = Date.now()
    rec.useCount = (rec.useCount || 0) + 1
    this.summaryCache = null
    this.touchActivity()
    this.saveToDisk()

    let totpCode: string | undefined
    if (rec.encryptedTotpSecret) {
      const secret = this.decryptSecret(rec.encryptedTotpSecret)
      const generated = computeTotpCode(secret)
      if (generated) totpCode = generated.code
    }

    return {
      username: rec.username,
      password: this.decryptSecret(rec.encryptedPassword),
      totpCode
    }
  }

  getTotpCode(id: string): PasswordTotpCode | null {
    if (this.isLocked()) return null
    const rec = this.state.entries.find((e) => e.id === id)
    if (!rec || !rec.encryptedTotpSecret) return null
    const secret = this.decryptSecret(rec.encryptedTotpSecret)
    return computeTotpCode(secret)
  }

  importFromCsv(csvText: string): PasswordImportResult {
    if (this.isLocked()) return { imported: 0, updated: 0, skipped: 0 }
    const rows = parseCsvRows(csvText)
    if (rows.length < 2) return { imported: 0, updated: 0, skipped: 0 }

    const headers = rows[0].map((h) => h.trim().toLowerCase())
    const findCol = (names: string[]): number => headers.findIndex((h) => names.includes(h))

    const nameIdx = findCol(['name', 'title', 'site'])
    const urlIdx = findCol(['url', 'origin', 'login_uri', 'website'])
    const userIdx = findCol(['username', 'login_username', 'email', 'user'])
    const passIdx = findCol(['password', 'login_password'])
    const noteIdx = findCol(['note', 'notes', 'comment'])
    const totpIdx = findCol(['totp', 'login_totp', 'otp'])
    const spaceIdx = findCol(['spaceid'])

    if (urlIdx === -1 || passIdx === -1) {
      return { imported: 0, updated: 0, skipped: rows.length - 1 }
    }

    let imported = 0
    let updated = 0
    let skipped = 0
    const now = Date.now()

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i]
      const rawUrl = (r[urlIdx] || '').trim()
      const password = r[passIdx] || ''
      const username = (userIdx !== -1 ? r[userIdx] || '' : '').trim()
      const title = (nameIdx !== -1 ? r[nameIdx] || '' : '').trim()
      const notes = (noteIdx !== -1 ? r[noteIdx] || '' : '').trim() || undefined
      const rawTotp = (totpIdx !== -1 ? r[totpIdx] || '' : '').trim()
      const spaceId = r[spaceIdx]?.trim() || undefined

      const parsed = normalizeOriginAndHost(rawUrl)
      if (!parsed || !password) {
        skipped++
        continue
      }

      const existing = this.state.entries.find(
        (e) =>
          normalizeOriginKey(e.origin) === parsed.originKey &&
          e.username.trim().toLowerCase() === username.toLowerCase() &&
          e.spaceId === spaceId
      )

      const encryptedTotp =
        rawTotp && parseTotpInput(rawTotp) ? this.encryptSecret(rawTotp) : undefined

      if (existing) {
        existing.encryptedPassword = this.encryptSecret(password)
        existing.strength = evaluatePasswordStrength(password)
        if (title) existing.title = title
        if (notes) existing.notes = notes
        if (encryptedTotp) existing.encryptedTotpSecret = encryptedTotp
        existing.updatedAt = now
        updated++
      } else {
        this.state.entries.push({
          id: `pwd-${now}-${randomBytes(3).toString('hex')}`,
          origin: parsed.origin,
          host: parsed.host,
          title: title || parsed.host,
          username,
          spaceId,
          encryptedPassword: this.encryptSecret(password),
          encryptedTotpSecret: encryptedTotp,
          strength: evaluatePasswordStrength(password),
          notes,
          createdAt: now,
          updatedAt: now,
          useCount: 0
        })
        imported++
      }
    }

    if (imported > 0 || updated > 0) {
      this.touchActivity()
      this.saveToDisk()
      this.emitChange()
    }
    return { imported, updated, skipped }
  }

  exportToCsv(): string | null {
    if (this.isLocked()) return null
    const header = 'name,url,username,password,note,totp,spaceId'
    const lines = [header]
    for (const rec of this.state.entries) {
      const password = this.decryptSecret(rec.encryptedPassword)
      const totp = rec.encryptedTotpSecret ? this.decryptSecret(rec.encryptedTotpSecret) : ''
      lines.push(
        [
          escapeCsvCell(rec.title),
          escapeCsvCell(rec.origin),
          escapeCsvCell(rec.username),
          escapeCsvCell(password),
          escapeCsvCell(rec.notes || ''),
          escapeCsvCell(totp),
          escapeCsvCell(rec.spaceId ?? '')
        ].join(',')
      )
    }
    return lines.join('\n')
  }
}
