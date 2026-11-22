import React, { Component, ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
  fallbackTitle?: string
}

interface State {
  hasError: boolean
  error: Error | null
}

export default class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary caught error]:', error, errorInfo)
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, error: null })
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex-1 w-full h-full min-h-[350px] flex flex-col items-center justify-center p-8 bg-navy-900 text-slate-200">
          <div className="bg-navy-800 border border-red-500/40 rounded-2xl p-6 max-w-lg w-full flex flex-col gap-4 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-3">
              <span className="text-3xl">🛡️</span>
              <div>
                <h3 className="text-sm font-bold text-red-300">
                  {this.props.fallbackTitle || 'TIYAN Interface Recovered from Error'}
                </h3>
                <p className="text-xs text-slate-400">
                  A component error occurred. You can reset component state or reload the interface.
                </p>
              </div>
            </div>
            {this.state.error && (
              <pre className="p-3 bg-navy-900/90 border border-navy-700 rounded-xl text-[11px] font-mono text-red-300 overflow-x-auto whitespace-pre-wrap max-h-48">
                {this.state.error.message || String(this.state.error)}
              </pre>
            )}
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={this.handleReset}
                className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity shadow-md"
              >
                🔄 Reset State
              </button>
              <button
                onClick={this.handleReload}
                className="px-4 py-2 bg-navy-700 hover:bg-navy-600 text-slate-200 rounded-xl text-xs font-semibold border border-navy-600 transition-colors"
              >
                ⚡ Reload UI
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
