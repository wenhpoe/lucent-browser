import type { TabInfo } from '@shared/types'

const labels = {
  request: '正在请求网页',
  committed: '正在读取网页',
  interactive: '正在加载网页资源',
  complete: '加载完成'
}

interface Props {
  tab: TabInfo
  placement?: 'header' | 'tab'
}

export function PageLoadProgress({ tab, placement = 'tab' }: Props) {
  if (tab.isInternal || tab.isHibernated) return null
  const stage = tab.loadStage ?? (tab.isLoading ? 'request' : undefined)
  if (!stage || stage === 'failed' || stage === 'stopped') return null
  const announce = placement === 'header' && tab.isLoading
  return (
    <span
      data-load-progress={placement}
      data-stage={stage}
      role={announce ? 'progressbar' : undefined}
      aria-label={announce ? '网页加载进度' : undefined}
      aria-valuetext={announce ? labels[stage] : undefined}
      aria-hidden={!announce}
    />
  )
}
