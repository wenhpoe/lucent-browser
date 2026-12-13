import type { GithubAuthHealth } from '@shared/types'
import { LUCENT_APP_VERSION } from '@shared/version'

const delays = [30_000, 60_000, 120_000]

type Result = { status: 'valid' } | { status: 'expired' | 'offline'; reason: string }

async function verify(fetchUser: () => Promise<Response>, accountId?: number): Promise<Result> {
  try {
    const response = await fetchUser()
    if (response.status === 401) {
      return { status: 'expired', reason: '检查 GitHub 账号返回 HTTP 401。' }
    }
    if (!response.ok) {
      return { status: 'offline', reason: `检查 GitHub 账号返回 HTTP ${response.status}。` }
    }
    const user = await response.json() as { id?: number } | null
    if (!user?.id || !Number.isSafeInteger(user.id)) {
      return { status: 'offline', reason: '无法确认 GitHub 账号。' }
    }
    if (accountId && user.id !== accountId) {
      return { status: 'expired', reason: '凭证对应的 GitHub 账号与原账号不符。' }
    }
    return { status: 'valid' }
  } catch {
    return { status: 'offline', reason: '未能获取 GitHub 账号信息，请检查网络连接。' }
  }
}

export function incident(operation: string, reason: string): GithubAuthHealth['incident'] {
  return { at: Date.now(), version: LUCENT_APP_VERSION, operation, reason }
}

export class GithubAuthCheck {
  private timer?: ReturnType<typeof setTimeout>
  private inFlight?: Promise<void>
  private generation = 0

  constructor(
    private readonly fetchUser: () => Promise<Response>,
    private readonly accountId: number | undefined,
    private readonly publish: (health: GithubAuthHealth) => void
  ) {}

  cancel(): void {
    this.generation++
    clearTimeout(this.timer)
    this.inFlight = undefined
  }

  run(previous?: GithubAuthHealth, operation?: string, attempt = 0): Promise<void> {
    if (this.inFlight) return this.inFlight
    clearTimeout(this.timer)
    const generation = this.generation
    const health: GithubAuthHealth = {
      status: 'checking',
      firstAuthorizedAt: previous?.firstAuthorizedAt,
      checkedAt: previous?.checkedAt,
      incident: operation && attempt === 0
        ? incident(operation, '正在核对本机账号。')
        : previous?.incident
    }
    this.inFlight = verify(this.fetchUser, this.accountId).then(result => {
      if (generation !== this.generation) return
      this.inFlight = undefined
      const next: GithubAuthHealth = { ...health, checkedAt: Date.now(), status: result.status }
      if (result.status === 'valid') {
        if (next.incident && (operation || previous?.status !== 'valid')) {
          next.incident = { ...next.incident, reason: '随后账号验证通过，已继续使用原授权。' }
        }
      } else {
        next.incident = (operation || attempt > 0) && health.incident
          ? { ...health.incident, reason: result.reason }
          : incident('检查 GitHub 账号时遇到异常', result.reason)
        const delay = delays[attempt]
        if (result.status === 'offline' && delay) {
          next.status = 'retry'
          next.retryCount = attempt + 1
          next.retryAt = Date.now() + delay
          this.timer = setTimeout(() => void this.run(next, operation, attempt + 1), delay)
        }
      }
      this.publish(next)
    })
    this.publish(health)
    return this.inFlight
  }
}
