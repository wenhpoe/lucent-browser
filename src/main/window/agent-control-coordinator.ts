import type { AgentControlState } from '@shared/types'

export class AgentControlCoordinator {
  readonly sessions = new Map<string, AgentControlState>()
  readonly stopped = new Set<string>()
  readonly waiters = new Map<string, Set<(result: 'agent-controlling' | 'stopped') => void>>()

  check(space: string): void {
    if (this.stopped.has(space)) throw new Error('AGENT_STOPPED: 用户已停止任务')
    if (this.sessions.get(space)?.mode === 'user-controlling') {
      throw new Error('USER_TAKEOVER: 用户已接管页面')
    }
  }
}
