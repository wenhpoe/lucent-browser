import { Worker } from 'node:worker_threads'

export interface EncryptedEnvelope {
  v: 1
  algo: 'aes-256-gcm'
  salt: string
  iv: string
  tag: string
  ciphertext: string
  updatedAt: number
}

// Self-contained so the bundled Electron entry needs no additional worker asset.
async function transform(mode: 'seal' | 'open', data: unknown, password: string): Promise<unknown> {
  const crypto = require('node:crypto') as typeof import('node:crypto')
  const env = data as EncryptedEnvelope
  const seal = mode === 'seal'
  const salt = seal ? crypto.randomBytes(16) : Buffer.from(env.salt, 'base64')
  const iv = seal ? crypto.randomBytes(12) : Buffer.from(env.iv, 'base64')
  const key = await new Promise<Buffer>((resolve, reject) => {
    crypto.pbkdf2(password, salt, 120_000, 32, 'sha256', (err, value) => {
      if (err) reject(err)
      else resolve(value)
    })
  })
  if (!seal) {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'))
    return JSON.parse(Buffer.concat([
      decipher.update(Buffer.from(env.ciphertext, 'base64')), decipher.final()
    ]).toString('utf8'))
  }
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()])
  return {
    v: 1, algo: 'aes-256-gcm', updatedAt: Date.now(),
    salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64')
  }
}

async function run<T>(...args: Parameters<typeof transform>): Promise<T> {
  const code = [
    "const { parentPort, workerData } = require('node:worker_threads')",
    'const transform = ' + transform.toString(),
    'transform(...workerData).then(value => parentPort.postMessage({value}),',
    'error => parentPort.postMessage({error: error.message}))'
  ].join('\n')
  let worker: Worker
  try {
    worker = new Worker(code, { eval: true, workerData: args })
  } catch {
    return await transform(...args) as T
  }
  const reply = await new Promise<{ value: T; error?: string } | null>((resolve) => {
    worker.once('message', resolve)
    worker.once('error', () => resolve(null))
    worker.once('exit', () => resolve(null))
  })
  if (!reply) return await transform(...args) as T
  if (reply.error) throw new Error(reply.error)
  return reply.value
}

export function encryptEnvelope(data: unknown, password: string): Promise<EncryptedEnvelope> {
  return run('seal', data, password)
}

export function decryptEnvelope<T>(data: EncryptedEnvelope, password: string): Promise<T> {
  return run('open', data, password)
}
