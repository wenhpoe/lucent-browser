import React from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'

interface ErrorBoundaryProps {
  children: React.ReactNode
  scope?: string
  compact?: boolean
  onReset?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

/**
 * Optical Glass React ErrorBoundary:
 * Prevents any single view or panel exception from blanking out the entire Lucent window.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error || '未知渲染错误')
    return { hasError: true, message }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[LUCENT][ErrorBoundary:${this.props.scope || 'root'}]`, error, info.componentStack)
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' })
    this.props.onReset?.()
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    if (this.props.compact) {
      return (
        <div className="w-full h-full flex items-center justify-center p-3">
          <div className="liquid-glass-strong rounded-[14px] px-3.5 py-2.5 flex items-center gap-2.5 text-[12px] text-[var(--text-primary)]">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate max-w-[240px]">组件异常：{this.state.message}</span>
            <button
              type="button"
              onClick={this.handleReset}
              className="h-6 px-2.5 rounded-full lucent-cta text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCw className="w-3 h-3" />
              <span>恢复</span>
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="w-full h-full flex items-center justify-center p-6 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="liquid-glass-strong rounded-[20px] p-6 max-w-[420px] w-full flex flex-col items-center text-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-500">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="text-[15px] font-semibold">
            {this.props.scope ? `${this.props.scope} 遇到意外异常` : '界面遇到意外异常'}
          </div>
          <div className="text-[12px] text-[var(--text-secondary)] leading-relaxed break-all max-h-[84px] overflow-auto">
            {this.state.message}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="h-8 px-4 rounded-full lucent-cta text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>立即恢复界面</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
